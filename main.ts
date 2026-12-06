// BTC Ledger bot: selective relative-strength trend following against BTC.
//
// Idea in one line: stay in BTC almost all the time; only put the minimum
// 20% of holdings into the single strongest of ETH/SOL/RAY when its
// BTC-quoted trend is already clearly up on two horizons, and get out on a
// wide trailing stop or a clear short-horizon reversal. The score is
// final BTC x (1 - worst drawdown) and every round trip costs 0.6% of the
// amount traded, so turnover and drawdown are both taxed twice: few,
// small, high-conviction trades beat constant rotation.
//
// Protocol: one JSON candle line in, one JSON decision line out, in
// lockstep, until stdin closes. Prices are integer strings in pBTC
// (1e-12 BTC) per whole unit; dividing by 1e12 gives BTC per unit, well
// inside float64 integer precision for these magnitudes, and only ratios
// of prices drive decisions. Fully deterministic: no clock, no randomness,
// no network, no files.

const STEP_MS = 15 * 60_000;
const ASSETS = ['ETH', 'SOL', 'RAY'];

// Strategy parameters (see STRATEGY.md for how these were chosen).
const WARMUP_STEPS = 32; // no entries before this step
const LB_SHORT = 12; // 3 hours of 15-minute candles
const LB_LONG = 32; // 8 hours
const ENTRY_SCORE = 0.012; // weighted log-return needed to enter
const TRAIL_STOP = 0.045; // exit 4.5% below the best close since entry
const EXIT_SHORT = -0.01; // 3h log-return that, with score < 0, exits
const COOLDOWN_STEPS = 20; // per-asset pause after an exit
const MAX_ENTRIES = 3;
const LAST_ENTRY_STEP = 232; // no fresh trend entries in the last 14h
const EXIT_BY_STEP = 284; // flatten before the forced final sale
const FALLBACK_STEP = 252; // eligibility round trip if nothing traded yet
const ALLOC_PCT = 20; // minimum size: drawdown control beats size here

interface Pending {
  side: 'buy' | 'sell';
  pct: number;
  equity: number; // total holdings E (BTC) when decided
  closeBtc: number; // deciding candle's close, BTC per unit
  t: number;
}

const closes = new Map<string, number[]>(); // BTC per unit, per asset
const lastClose = new Map<string, number>();
const position = new Map<string, number>(); // units held
const pending = new Map<string, Pending>();
const peakClose = new Map<string, number>();
const cooldownUntil = new Map<string, number>();
let btcBalance = 1;
let entries = 0;
let fallbackState = 0; // 0 not used, 1 bought, 2 done
let step = -1;
let lastStepT = -1;

for (const a of ASSETS) {
  closes.set(a, []);
  position.set(a, 0);
}

function equity(): number {
  let e = btcBalance;
  for (const a of ASSETS) e += (position.get(a) ?? 0) * (lastClose.get(a) ?? 0);
  return e;
}

/** Weighted two-horizon log-return score, or null without enough history. */
function signal(asset: string): { score: number; short: number; long: number } | null {
  const v = closes.get(asset);
  if (!v || v.length <= LB_LONG) return null;
  const last = v[v.length - 1];
  const short = Math.log(last / v[v.length - 1 - LB_SHORT]);
  const long = Math.log(last / v[v.length - 1 - LB_LONG]);
  return { score: 0.55 * short + 0.45 * long, short, long };
}

function decide(asset: string, t: number, openBtc: number, closeBtc: number): object {
  if (t !== lastStepT) {
    lastStepT = t;
    step += 1;
  }
  // Settle this asset's pending order: it fills at this candle's open only
  // when this is the very next step; a gap means the order was rejected.
  const p = pending.get(asset);
  if (p) {
    pending.delete(asset);
    if (t === p.t + STEP_MS) {
      if (p.side === 'buy') {
        const spend = (p.equity * p.pct) / 100;
        if (spend <= btcBalance) {
          position.set(asset, (position.get(asset) ?? 0) + (spend * 0.997) / openBtc);
          btcBalance -= spend;
        }
      } else {
        const held = position.get(asset) ?? 0;
        const amount = Math.min(held, (p.equity * p.pct) / 100 / p.closeBtc);
        if (amount > 0) {
          btcBalance += amount * openBtc * 0.997;
          position.set(asset, held - amount);
        }
      }
    }
  }

  closes.get(asset)?.push(closeBtc);
  lastClose.set(asset, closeBtc);
  const e = equity();
  const heldValue = (position.get(asset) ?? 0) * closeBtc;
  const held = heldValue > 0.005 * e;
  const sig = signal(asset);

  const order = (side: 'buy' | 'sell', pct: number): object => {
    pending.set(asset, { side, pct, equity: e, closeBtc, t });
    return { action: side, pct };
  };

  if (held) {
    peakClose.set(asset, Math.max(peakClose.get(asset) ?? closeBtc, closeBtc));
    if (step >= EXIT_BY_STEP) return order('sell', 100);
    if (fallbackState === 1 && asset === 'ETH' && step >= FALLBACK_STEP + 4) {
      fallbackState = 2;
      return order('sell', 100);
    }
    const peak = peakClose.get(asset) ?? closeBtc;
    if (closeBtc < peak * (1 - TRAIL_STOP) || (sig !== null && sig.short < EXIT_SHORT && sig.score < 0)) {
      cooldownUntil.set(asset, step + COOLDOWN_STEPS);
      peakClose.delete(asset);
      return order('sell', 100);
    }
    return { action: 'hold' };
  }

  // Prize eligibility needs at least one filled trade. If the trend filter
  // never fired, do one minimum-size ETH round trip late in the window:
  // expected cost is the 0.6% round-trip fee on 20% of holdings (~0.12%),
  // far cheaper than forfeiting eligibility.
  if (entries === 0 && fallbackState === 0 && step >= FALLBACK_STEP && asset === 'ETH') {
    fallbackState = 1;
    peakClose.set(asset, closeBtc);
    return order('buy', ALLOC_PCT);
  }

  if (step < WARMUP_STEPS || step > LAST_ENTRY_STEP || sig === null) return { action: 'hold' };
  if (entries >= MAX_ENTRIES) return { action: 'hold' };
  if (step < (cooldownUntil.get(asset) ?? -1)) return { action: 'hold' };
  if (sig.score < ENTRY_SCORE || sig.short <= 0 || sig.long <= 0) return { action: 'hold' };
  // One position at a time, and only the strongest asset: the three are
  // highly correlated against BTC, so a second position mostly adds
  // drawdown, not diversification.
  for (const a of ASSETS) {
    if ((position.get(a) ?? 0) * (lastClose.get(a) ?? 0) > 0.005 * e) return { action: 'hold' };
    if (a !== asset) {
      const other = signal(a);
      if (other !== null && other.score > sig.score + 1e-12) return { action: 'hold' };
    }
  }
  entries += 1;
  peakClose.set(asset, closeBtc);
  return order('buy', ALLOC_PCT);
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  let answer: object = { action: 'hold' };
  try {
    const c = JSON.parse(line) as { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
    if (
      typeof c.asset === 'string' &&
      ASSETS.includes(c.asset) &&
      Number.isSafeInteger(c.t) &&
      typeof c.open === 'string' &&
      typeof c.close === 'string' &&
      /^[0-9]{1,20}$/.test(c.open) &&
      /^[0-9]{1,20}$/.test(c.close)
    ) {
      const openBtc = Number(c.open) / 1e12;
      const closeBtc = Number(c.close) / 1e12;
      if (openBtc > 0 && closeBtc > 0) answer = decide(c.asset, c.t as number, openBtc, closeBtc);
    }
  } catch {
    answer = { action: 'hold' };
  }
  if (!process.stdout.write(`${JSON.stringify(answer)}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
