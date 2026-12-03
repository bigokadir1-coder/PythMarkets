# Keeper — live proof on Solana devnet

**Date:** 2026-12-03 (all times UTC; WIB = UTC+7) · **Network:** devnet only
**Keeper wallet (builder):** `6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh`
**Program:** `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` (pm-AMM)
**mUSDC mint:** `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`

The keeper daemon (`keeper.cjs`, started 03:40:41 UTC, restarted 03:49:09 UTC
after a registry-schema tolerance fix) polls `markets.json` every 15 s and
auto-resolves due keeper-created markets from the live Pyth push feed.
**Every transaction below was verified via devnet RPC `getTransaction`
(`err: null`, pm-AMM program in the instruction list).** No private key
appears anywhere in this file.

## (a) Price market — full cycle, keeper-resolved

**Market:** "SOL above $71 in 6 min?" — **PDA
`AemVvpcsNzA3zsW6y66ytDnrj319sVVghs59K7i3SqG6`**, market id
**139139785637614**, feed SOL/USD, strike **$71**, direction **above**,
duration 360 s, deposit 10 mUSDC.
**Link:** https://pm-amm-devnet.vercel.app/market/139139785637614 ·
**Explorer:** https://solscan.io/account/AemVvpcsNzA3zsW6y66ytDnrj319sVVghs59K7i3SqG6?cluster=devnet

| Step | Evidence |
|---|---|
| Pyth at creation | SOL/USD **$71.05429522**, publish_time 1796269246 (03:40:46 UTC), age 9 s, conf $0.02032, verification level 1 — account `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`. Strike $71 = spot rounded to nearest $0.50, so the outcome was genuinely decided by the feed at endTs, not pre-decided. |
| Create (360 s, 10 mUSDC) | Tx `4D5Wws5mPGau9F343vw1HDYfStg9zjg4yujJghrfKQajhUNff2szZh7knQFCRdPECMvVR1cJLjWkzTGa6daaB2r4`, finalized slot 528892316, blockTime 03:40:56 UTC (10:40:56 WIB), err null. https://solscan.io/tx/4D5Wws5mPGau9F343vw1HDYfStg9zjg4yujJghrfKQajhUNff2szZh7knQFCRdPECMvVR1cJLjWkzTGa6daaB2r4?cluster=devnet |
| Buy YES 2 mUSDC | Tx `5WG96MPNqtW1Xpng3qDRNSQghvnhE1UVfJX954aUHnoj1MangHmW9VnkUnsyGMATg9YN6uTa7QtzskJbegk9ChzY`, finalized slot 528892343, blockTime 03:41:03 UTC, err null. Bought **3.700606 YES**; YES price 50.00% → 55.92%. https://solscan.io/tx/5WG96MPNqtW1Xpng3qDRNSQghvnhE1UVfJX954aUHnoj1MangHmW9VnkUnsyGMATg9YN6uTa7QtzskJbegk9ChzY?cluster=devnet |
| endTs | 1796269615 = 03:46:55 UTC (10:46:55 WIB) |
| **Keeper auto-resolve** | Keeper tick 03:46:57 UTC: re-checked on-chain `resolved == false` + authority == keeper, then read Pyth SOL/USD **$71.10815894**, publish_time **1796269600** (03:46:40 UTC), **age 17 s**, conf **$0.02462128**, exponent −8, verification level **1**. $71.10815894 > $71 strike ("above") → **resolve YES**. No human touched it — the daemon did it on its next 15 s tick after endTs. |
| Resolve tx | `gThBB34UuPYQaHCDFaVqimjj2xi2tyx3qdQNrtfApgqBbDYbBJY8TWj2syQeZU3o3FgvPx3ESCoghnF6zYyM12H`, finalized slot 528893829, blockTime 03:46:59 UTC (10:46:59 WIB), fee 5,000 lamports, err null, pm-AMM program present. Keeper re-fetched the market and confirmed `winningSide = 1` (YES). https://solscan.io/tx/gThBB34UuPYQaHCDFaVqimjj2xi2tyx3qdQNrtfApgqBbDYbBJY8TWj2syQeZU3o3FgvPx3ESCoghnF6zYyM12H?cluster=devnet |
| Claim winnings | Tx `3MbbjtTuNo94eMHauAZTax9SECccCdAhH1umNdSq797SxRaDUWLYWRipZNr46jFdZpV34v9KgsUPBYiqxW1C8XwE`, finalized slot 528894209, blockTime 03:48:29 UTC (10:48:29 WIB), err null. https://solscan.io/tx/3MbbjtTuNo94eMHauAZTax9SECccCdAhH1umNdSq797SxRaDUWLYWRipZNr46jFdZpV34v9KgsUPBYiqxW1C8XwE?cluster=devnet |
| **mUSDC recovered** | **3.700606 mUSDC** — exactly the YES held, paid 1:1. mUSDC 924.297146 → **927.997752** at claim time. YES balance 0 afterwards (ATA closed by the program, expected). |

Keeper log excerpt (`keeper/keeper.log`):
```
[2026-12-03T03:46:57.111Z] due: SOL above $71 in 6 min? | market AemVvpcsNzA3zsW6y66ytDnrj319sVVghs59K7i3SqG6 (id 139139785637614) | feed SOL/USD strike $71 above
[2026-12-03T03:46:57.989Z]   Pyth SOL/USD $71.10815894 (publish_time 1796269600, age 17s, conf $0.02462128, verif 1) | strike $71 above -> resolve YES
[2026-12-03T03:47:04.023Z]   RESOLVED YES tx gThBB34UuPYQaHCDFaVqimjj2xi2tyx3qdQNrtfApgqBbDYbBJY8TWj2syQeZU3o3FgvPx3ESCoghnF6zYyM12H ...
```

### Bonus: keeper also resolved a second market it did not create

A concurrent agent (creation-form work) added its own keeper-owned market
to the shared registry while this proof ran: "SOL/USD above $71 (6m)",
PDA `CNE3boxu6Bo3moBDhnBxiyysLsnjGfGdAz5oU1cyvCs2`, id 44039100724933,
strike $71 above, endTs 1796269895 (03:51:35 UTC), `autoResolve: true`,
no `status` field. The keeper was made tolerant of the missing status
(field absent ⇒ treated as live; the on-chain `resolved` re-check remains
the real double-resolve guard) and resolved it too:

- Pyth SOL/USD **$71.23313369**, publish_time **1796269892**, **age 9 s**,
  conf $0.01886495, verif 1 → $71.23313369 > $71 → **YES**.
- Resolve tx `59fx1EGUZcYZETCm2SwpHCjHPy4hkpMdAmKgMrWKcQotsDG1kLwi78rNSJWj21FU7mhxi8mWav9yMcZTcEbvhjev`,
  finalized slot 528895007, blockTime 03:51:42 UTC (10:51:42 WIB),
  err null. https://solscan.io/tx/59fx1EGUZcYZETCm2SwpHCjHPy4hkpMdAmKgMrWKcQotsDG1kLwi78rNSJWj21FU7mhxi8mWav9yMcZTcEbvhjev?cluster=devnet
- That market's claim is the other agent's job, not this proof's.

## (b) Live demo market (3600 s — still open, keeper watching)

**Market:** "SOL above $71 in 60 min?" — **PDA
`F8S1BpvDin7LC2ApfPpQvXkgn6ZKqA3iTPDeo9AWaL5d`**, market id
**274253570202649**, feed SOL/USD, strike **$71**, direction **above**,
duration 3600 s, deposit 50 mUSDC.
**Link:** https://pm-amm-devnet.vercel.app/market/274253570202649 ·
**Explorer:** https://solscan.io/account/F8S1BpvDin7LC2ApfPpQvXkgn6ZKqA3iTPDeo9AWaL5d?cluster=devnet

| Step | Evidence |
|---|---|
| Pyth at creation | SOL/USD **$71.21337307**, publish_time 1796269730, age 32 s, conf $0.02222097, verif 1. Strike $71 = spot rounded to nearest $0.50. |
| Create (3600 s, 50 mUSDC) | Tx `2XNPMh1dT6ueiv79oK3zZSPcNYm6hGfKprk7yNX2v1cJJ5FzGjRu32fTCXRYegXyLgnVgDNxxcWR95qATTk8yXhw`, finalized slot 528894429, blockTime 03:49:23 UTC (10:49:23 WIB), err null. https://solscan.io/tx/2XNPMh1dT6ueiv79oK3zZSPcNYm6hGfKprk7yNX2v1cJJ5FzGjRu32fTCXRYegXyLgnVgDNxxcWR95qATTk8yXhw?cluster=devnet |
| Buy YES 2 mUSDC | Tx `4dJhc1Ep1xbjWFTcY8spz8mTX3pcRqHmSkc39b9gVamEdPW4pFNuxfbVhp7HgkEUFbx4tdW4SKmPoHTQQQMona8d`, finalized slot 528894456, blockTime 03:49:29 UTC, err null. Bought **3.872235 YES**; YES now 51.23%. https://solscan.io/tx/4dJhc1Ep1xbjWFTcY8spz8mTX3pcRqHmSkc39b9gVamEdPW4pFNuxfbVhp7HgkEUFbx4tdW4SKmPoHTQQQMona8d?cluster=devnet |
| endTs | 1796273362 = 04:49:22 UTC (**11:49:22 WIB**) — **NOT resolved; the keeper keeps watching it and will auto-resolve it at endTs from the live Pyth feed.** Registry status: `live`. |

## Final balances (builder wallet, after all proof steps)

- **SOL 0.829433425** (was 0.94437095 at keeper start)
- **mUSDC 876.027752** (was 946.277146 at keeper start; out: 10 + 2 + 50 + 2
  deposits/buys for the two proof markets, in: 3.700606 claimed, plus
  ~0.03 mUSDC creator-fee inflow from trades since the claim — the
  concurrent agent's market also moved 10 mUSDC through the same wallet,
  so the wallet total is not a clean per-market ledger; the per-market
  numbers above are exact)

## What was proven

1. The keeper daemon runs, polls every 15 s, and resolves a due market
   **by itself** — no manual resolve call was made for market (a).
2. The resolution decision came from the **live Pyth push feed** read at
   endTs (price $71.10815894, age 17 s, verif 1, conf $0.0246 ≈ 3.5 bps —
   well inside the 50 bps limit), not from a stale or guessed price.
3. The resolved side (YES) matches the rule: price > strike for "above".
4. Claim paid back the full YES balance 1:1 (3.700606 mUSDC).
5. The keeper also handled a registry entry written in a different schema
   (missing `status`), resolving it correctly — and never double-resolved
   anything (both resolved markets show exactly one resolve tx each).
6. A 3600 s demo market is live for judges, with the keeper watching it.

## Keeper state

- Daemon **running** (restarted 03:49:09 UTC with the status-tolerance fix;
  pid 14751 at proof time) — `NODE_USE_ENV_PROXY=1 nohup node keeper.cjs`.
  It will auto-resolve the 3600 s demo market at 04:49:22 UTC.
- Registry: `keeper/markets.json` (3 markets: 1 claimed, 1 resolved,
  1 live). Log: `keeper/keeper.log`.
- Caveat: the registry and the builder wallet are shared with a concurrent
  agent (creation-form work) — its market (PDA `CNE3...`) and its trade tx
  `2iust685g6ND8JNLw8KwZPqkDuqYbDUiY1hTwbK5fosyT71nT5nF4hhLURvBqcsDGvoTnTt5ADWqrzkGJbF9kny8`
  are not part of this proof, but the keeper resolving its market is
  documented above because it is keeper behaviour worth showing.
