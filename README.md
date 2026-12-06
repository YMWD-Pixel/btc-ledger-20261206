# btc-ledger-20261206

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/YMWD-Pixel/btc-ledger-20261206/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/YMWD-Pixel/btc-ledger-20261206/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A selective relative-strength trend bot for the make.fun BTC Ledger
bounty: trade ETH/SOL/RAY against BTC on 15-minute candles for 288
steps, starting from 1 BTC of paper money, scored on
final BTC × (1 − worst drawdown).

It stays in BTC almost all the time, holds at most one minimum-size
(20%) position in the strongest asset when its two-horizon trend
against BTC is clearly up, exits on a wide trailing stop or a clear
reversal, and guarantees prize eligibility with a late minimum-size
round trip if no trend entry ever fires. See [STRATEGY.md](STRATEGY.md)
for the full logic and the backtests behind the parameters.

Run: `node main.ts` — reads one JSON candle per line on stdin, writes
one JSON decision per line on stdout. No dependencies, no network,
deterministic.
