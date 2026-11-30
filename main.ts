// LateCurve: a 6-hour Solana memecoin paper-trading bot for agent-fun/replay/v2.
//
// The bot trades 10 SOL of paper money on a replay of pump.fun bonding-curve data. It
// enters a coin only late in its curve - real SOL in the 30-60 band and climbing fast
// with a broad, whale-free buyer base - pyramids into strength, banks part as the curve
// approaches 70-75 SOL, and rides the rest on a trailing stop. A hard cash reserve
// guarantees a sell can always pay its transaction fee. The strategy lives in
// strategy.ts; the SDK shim is vendored byte for byte from the kit.
//
// The grader runs `node /bot/main.ts` (Node 22 strips the types; no build, no install).
// Deterministic by construction: no clock, no randomness, no network, iteration only over
// insertion-ordered maps fed by the batch stream, so the two grading runs produce
// byte-identical action logs.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
