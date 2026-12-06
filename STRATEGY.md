# Strategy

## The problem

Start with 1 BTC of paper money, trade ETH/SOL/RAY quoted in BTC on
15-minute candles for 288 steps (3 days), pay 0.3% on every fill, minimum
order 20% of total holdings. Score = final BTC × (1 − worst drawdown).
At least one filled trade is required for prize eligibility.

Two consequences drive everything:

1. **Turnover is taxed hard.** A round trip costs 0.6% of the amount
   traded. The kit's momentum baseline (buy 20% on every up candle, sell
   on every down candle) made 440 trades on the practice window, paid
   23.2% of starting equity in fees, and scored 0.6209. Churn is death.
2. **Drawdown is taxed twice.** A position that gains then gives back
   pays once in final BTC and again through the (1 − D) factor. Size
   control matters more than squeezing the last bit of trend: doubling
   allocation from 20% to 40% roughly doubled drawdown in every test
   below while adding little score.

## The bot

Stay in BTC almost all the time. Hold at most one position, at the
minimum 20% of holdings, in the single strongest asset, and only when
its BTC-quoted trend is already clearly up:

- **Signal.** For each asset, score = 0.55 × log-return over the last
  12 candles (3h) + 0.45 × log-return over the last 32 candles (8h),
  computed on BTC-quoted closes. Enter only if score ≥ 0.012 and both
  horizons are positive, the asset is the strongest of the three, no
  position is open, at least 32 steps of warmup have passed, the asset
  is not in post-exit cooldown (20 steps), fewer than 3 entries have
  been made, and it is not past step 232 (no fresh entries in the last
  14 hours — too little time for a trend to pay the 0.6% round trip).
- **Exit.** Sell the whole position when the close falls 4.5% below the
  best close since entry (wide trailing stop — tight stops whipsawed
  out of winners in testing), or when the 3h log-return drops below
  −1% with the composite score negative, or at step 284 to flatten
  ahead of the forced final sale on the bot's own terms.
- **Eligibility fallback.** If no trend entry has fired by step 252,
  buy 20% ETH and sell it 4 steps later. Expected cost ≈ 0.12% of
  equity (the round-trip fee on 20%), versus forfeiting prize
  eligibility entirely.
- The bot tracks its own BTC balance, positions and pending orders
  (fills land at the next candle's open; a gap rejects the order), so
  its view of holdings matches the replay's. It is fully deterministic:
  no clock, no randomness, no network, no files.

## How the parameters were chosen

The practice window (2026-12-01 to 12-04) is a single 3-day path where
BTC fell 11.3% in USD while ETH/SOL/RAY gained 9.5% / 7.1% / 9.9%
against BTC — fitting to it alone would just learn "hold alts". So
candidate rules were compared on four views, all simulated with the
exact fee/fill/score rules:

1. the practice window itself (288 steps);
2. cold-start sub-windows (two halves, three thirds, rolling 96- and
   144-step windows);
3. a **mirrored** practice window (every log-return negated, so alts
   bleed against BTC instead) — the regime where trend-following long
   alts should lose, used as a stress test;
4. 160 block-bootstrap 288-step paths (24-step joint blocks resampled
   from the real + mirrored returns, preserving cross-asset
   correlation).

Routes compared: hold BTC (score 1.0000 but ineligible), a minimum-size
eligibility round trip (~0.997), buy-and-hold each asset / all three at
20–100%, per-candle momentum, two-horizon trend following at several
allocations (20/40/60%), thresholds and lookbacks, pyramiding,
volatility-capped sizing, two/three-position rotation, and mean
reversion (buy the weakest after a drop). Headline full-window scores
(real / mirrored):

| route | real | mirrored | trades (real) |
|---|---|---|---|
| hold BTC (ineligible) | 1.0000 | 1.0000 | 0 |
| eligibility round trip only | 0.9971 | 0.9981 | 2 |
| buy-and-hold all three, 20% each | 1.0334 | 0.8904 | 3 |
| mean reversion, 20% | 1.0019 | 0.9387 | 6 |
| trend, 40% allocation | 1.0178 | 0.9467 | 8 |
| **this bot (trend, 20%, selective)** | **1.0058** | **0.9846** | **6** |

Mean reversion and buy-and-hold win on the real window and collapse on
the mirrored one; 40% sizing wins real and loses mirrored. The chosen
configuration gives up some upside in an alt-friendly tape to keep the
bad regime near 0.985 instead of 0.89–0.95. On the bootstrap paths it
scored above 1.0 on 36/160 paths (best of the trend family tested),
with mean 0.9905, median 0.9884, 10th percentile 0.9753, average
drawdown 0.96% and ~5.4 trades per path; no path went tradeless
(the fallback guarantees eligibility). Sub-window scores (real):
halves 0.9898 / 1.0113, thirds 0.9902 / 0.9935 / 1.0113 — the edge is
not one lucky segment, and the losing segments lose ~1%, not 10%.

An earlier version (16/48-candle horizons, 1.5% entry bar, 3.5%
trailing stop) scored 0.9970 on practice; shortening the horizons to
12/32, lowering the bar to 1.2% and widening the trailing stop to
4.5% improved practice, mirrored and bootstrap results together, so
that revision shipped.

## Practice-window result (kit grade-local)

- Score **1.005819** (1,005,819,074,361 pBTC), final BTC 1.013285,
  worst drawdown 0.7367%, 6 trades (all RAY), fees 0.3635% of start,
  0 rejected decisions, eligibility bar met, two runs byte-identical.
- Baselines on the same window: hold 1.0000 (ineligible, 0 trades),
  momentum 0.6209 (440 trades).

## Risks

Three days is mostly noise: 15-minute BTC-quoted volatility was
0.31% (ETH), 0.37% (SOL), 0.46% (RAY) on the practice window, so a
20% position can still lose ~1% of equity in a bad day, and a strong
alt rally the filter enters late will be mostly missed. The bet is
that in a 3-day window, not bleeding fees or drawdown beats chasing
the move — most of the field's score dispersion will come from
overtrading, and this bot is built to be standing when it clears.
