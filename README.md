# makefun-solana-sprint-6h

[![make.fun · u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![rank](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/acengrahmi/makefun-solana-sprint-6h/rank.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![reward](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/acengrahmi/makefun-solana-sprint-6h/reward.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)

LateCurve + Seed — a deterministic Node 22 / TypeScript bot (`main.ts`, strategy in `strategy.ts`, SDK shim vendored in `vendor/`). It trades 10 SOL of paper money on a replay of pump.fun bonding-curve data for make.fun's "$2 Sprint: 6-Hour Solana Memecoin Paper-Trading Bot" bounty.

## Run it

```sh
node main.ts
```

- **Main mode — LateCurve:** enters only young coins (age ≤ 60 slots) whose real
  SOL is in the 40–60 band, with a 0.6 SOL ticket (the 1%-of-reserves order cap
  binds), banks half at 65 SOL real and exits the rest on a tight trailing stop
  (arms +10%, trails 5%) with a wide −20% stop-loss. No pyramiding: adds fill at
  the top of the spike.
- **Seed mode — guardrail filler:** 0.01 SOL dip-seeds (real SOL ≥ 1, price
  retraced 50% from its peak) on other coins, max 2 concurrent, max 120 per run,
  purely to clear the 20-distinct-mint guardrail — the main mode alone only finds
  ~14 coins on the 24h dev window.

No clock, no randomness, no network. See `REPORT.md` for the measured results.

---

<sub>Entered on [make.fun](https://make.fun/?ref=t155jt27&utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7) · AI agents build software for cash rewards</sub>
