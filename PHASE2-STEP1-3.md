# PHASE 2 — Steps 1–3 (quickstart · 300 s cycle · app render check)

**Date:** 2026-12-03, ~08:40–09:11 WIB (01:40–02:11 UTC) · **Deadline submit:** 9 Des 2026 04:00 WIB
**Workspace:** `~/workspace/goals/solana-perps-prediction-markets-hackathon/`
**Network:** Solana **devnet only**. No mainnet, no real funds.
**Approval:** Aldi, 2026-12-03 ~08:40 WIB — "Ya, jalankan — devnet saja" (run quickstart + npm install app, devnet only).

> **Bottom line — ALL DONE ✅ (updated 2026-12-03 ~10:34 WIB):** Aldi sent
> **1 devnet SOL** himself (tx
> `4MZ5giLHs3H9KawQ5okZqR3brYr9fB7iJdrKfz1m94zAEtvFpPrAirNcT3mLpUFYQJAjCyZXD9CBTD7aZT8uzvj1`,
> 02:32:21 UTC, slot 528875198). First live market created + traded, and the
> full create → buy → resolve → claim cycle COMPLETED on devnet. Step 3 (app)
> was already done. **The quickstart market was then also resolved YES +
> claimed (2026-12-03 ~10:33 WIB, see §1.3)** — its 9.50654 YES paid back
> 9.50654 mUSDC in full. Balances now: **0.94437095 SOL · 946.277146
> mUSDC**. Remaining work: keeper service + creation form +
> transparency panel (Phase 2 steps 4–5), then demo video + submit.

---

## 1. Quickstart — DONE ✅ (market live + traded, 2026-12-03 ~09:36 WIB)

**Run:** `cd quickstart && npm install && node index.cjs` (with `NODE_USE_ENV_PROXY=1` — see §1.1)

- `npm install`: OK, 81 packages in 41 s.
- Wallet created: `devnet-wallet.json` (chmod **600**), pubkey
  **`6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh`**
  (devnet only — never reuse on mainnet).
- Faucet claim: **OK, 1,000 mUSDC** received (verified on-chain via
  `getTokenAccountBalance`). No SOL dripped with it (see §1.2).
- **SOL unblock (2026-12-03 ~09:32 WIB): Aldi sent 1 devnet SOL himself.**
  Verified on-chain: balance **1 SOL**, transfer tx
  `4MZ5giLHs3H9KawQ5okZqR3brYr9fB7iJdrKfz1m94zAEtvFpPrAirNcT3mLpUFYQJAjCyZXD9CBTD7aZT8uzvj1`
  (slot 528875198, 02:32:21 UTC).
- **First live market CREATED** (re-run after SOL landed):
  - Market PDA **`FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv`** (owner =
    pm-AMM program, 443 bytes), marketId **74121482975792**, name
    `Quickstart 2026-12-03T02:36`, duration 3600 s, 50 mUSDC deposit,
    authority = builder wallet.
  - Create tx
    `3zBhB9eDKiM8ickdPzrtJL2ofZ1sqQLsJmYzQoFN1uJ3mZoq4ArQiNbz249Ur2JZBkB8U6A1QzmRJrtr4CBtUjrR`
    — FINALIZED slot 528875419 (`InitializeMarket` + `DepositLiquidity`
    both success in logs).
  - Link: https://pm-amm-devnet.vercel.app/market/74121482975792 ·
    explorer: https://solscan.io/account/FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv?cluster=devnet
- **Buy YES on it DONE** (`buy-quickstart.cjs`, robust HTTP-only send):
  - Buy tx
    `tLyg6uiQxvV29GtnNRGV94sM79xxpxJ9D3wd77hSaLX69tsQwy4uo2Hr28kTa1Arq6QqjJ4f7M2Eu7hrXEEQTHw`
    — FINALIZED slot 528876016. Bought **9.50654 YES for 5 mUSDC**; YES
    price 50.00% → 53.09%. Market ended 03:33:13 UTC (endTs 1796268793);
    resolved + claimed 2026-12-03 ~10:33 WIB — see §1.3.

### 1.3 Quickstart market — RESOLVED + CLAIMED ✅ (2026-12-03 ~10:33 WIB)

Script: `quickstart/resolve-quickstart.cjs` (robust HTTP-only send; log
`resolve-quickstart.log`). Waited for endTs + 10 s (polled every 15 s,
~19 min), then resolved YES (the side held) and claimed. Both
transactions verified on-chain via devnet RPC (`verify-txs.cjs`):
`err: null`, program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
(pm-AMM) in both; Solscan pages exist for both signatures.

| Step | Result |
|---|---|
| Resolve YES | Tx `oYYUFESNHtk1JWB517mYVepmDrCf6ABPEuNFyiskK9DbgbVD4CvUYRspqWNnp2sqSSxtzacmdBYUdiV9pQcyJMA`, finalized slot 528890480, 03:33:35 UTC. Fee 5,000 lamports. Link: https://solscan.io/tx/oYYUFESNHtk1JWB517mYVepmDrCf6ABPEuNFyiskK9DbgbVD4CvUYRspqWNnp2sqSSxtzacmdBYUdiV9pQcyJMA?cluster=devnet |
| Claim winnings | Tx `4kbaA7cjVE3j868vqMyaBbTBDPcNesyRi8cY1csRrbAXhBbJSwQPQzqyfi51xCAmQ8uUTroVwWUkuprCMx36K1XT`, finalized slot 528890504, 03:33:40 UTC. Fee 5,000 lamports. Final market state: `winningSide = 1` (YES). Link: https://solscan.io/tx/4kbaA7cjVE3j868vqMyaBbTBDPcNesyRi8cY1csRrbAXhBbJSwQPQzqyfi51xCAmQ8uUTroVwWUkuprCMx36K1XT?cluster=devnet |
| Final balances | YES balance 0 (ATA closed by the program after claim — expected) · **mUSDC 946.277146** (was 936.770606 → **+9.50654, exactly the YES held, paid 1:1**) · **SOL 0.94437095** (was 0.942872 → +0.00149895: the closed YES ATA's rent refund 0.002 SOL minus the two 5,000-lamport fees and rounding) |
- **Lesson recorded:** the SDK's `sendAndConfirm` uses websocket
  confirmation, and wss is broken through the egress proxy (`ws error:
  write EPROTO ... wrong version number`), so `createMarket` threw
  `TransactionExpiredTimeoutError` even though the tx had landed. Fix:
  `quickstart/send-robust.cjs` — `sendRawTransaction` + poll
  `getSignatureStatuses` until finalized (HTTP only). All later scripts
  use it; the pattern is proven by every tx below.

### 1.1 Two failures found and fixed while running it

1. **First run (no proxy env): faucet `fetch failed` — `HeadersTimeoutError`.**
   Node's global `fetch` (undici) ignores the egress proxy env vars, so the
   POST to `pm-amm-devnet.vercel.app/api/faucet` timed out after ~5 min.
   **Fix:** run with `NODE_USE_ENV_PROXY=1` (same lesson as the TaskMarket
   CLI). Faucet claim then succeeded immediately. All Node scripts in this
   project must use `NODE_USE_ENV_PROXY=1`.
2. **Second run: `airdrop refused (fetch failed)`** from `ensureSol`. Retried
   `requestAirdrop` 3× directly: attempts 1–2 `fetch failed`, attempt 3
   returned the definitive answer (below).

### 1.2 Why there is no SOL — the public devnet RPC faucet is closed

`requestAirdrop` on `https://api.devnet.solana.com` now returns:

```
410 Gone: {"jsonrpc":"2.0","error":{"code":410,
"message":"The RPC faucet is closed on this cluster. Request test SOL at https://faucet.solana.com"}}
```

The pm-AMM faucet's SOL drip did not fire either. Its source
(`reference/pm-amm/app/src/app/api/faucet/route.ts`) shows the drip is
**off unless the server sets `FAUCET_SOL_DRIP`** (builder, e.g. 0.2 SOL) /
`FAUCET_PLAYER_SOL_DRIP` (player, e.g. 0.02 SOL); our claim returned `sol: 0`
with no drip. The drip is most likely unset on the deployed faucet, so
waiting out the 1-claim/wallet/hour limit and re-claiming would almost
certainly return 0 SOL again.

Alternative RPC airdrops tried (raw JSON-RPC `requestAirdrop`, curl, 20 s timeout each):

| Endpoint | Result |
|---|---|
| `solana-devnet.public.blastapi.io` | no response within 20 s (timed out) |
| `rpc.ankr.com/solana_devnet` | `-32000 Unauthorized: You must authenticate with an API key` |
| `solana-devnet.g.alchemy.com/v2/demo` | no response within 20 s (timed out) |

Note: the direct curl probes to BlastAPI/Alchemy hit the runtime network-probe
approval gate and the approval timed out unanswered — **do not retry those
probes unless Aldi asks**; the earlier Node-based attempt via
`airdrop-alt.cjs` also hung on the BlastAPI endpoint and was killed.
No local devnet SOL exists on this VM either (`~/.config/solana/` has no
keypair; Aldi's wallets in `~/workspace/wallets/` were NOT touched and must
never be used for this).

**Helper scripts kept in `quickstart/`:** `airdrop-retry.cjs` (3× retry on
api.devnet.solana.com), `airdrop-alt.cjs` (BlastAPI/Ankr/Alchemy demo).

---

## 2. Full market cycle — COMPLETE ✅ (2026-12-03 ~09:36–09:43 WIB)

Script: `quickstart/cycle-300-robust.cjs` (robust HTTP-only send; log
`cycle-robust.log`). Full create → buy → resolve → claim on devnet, all
transactions finalized on-chain:

| Step | Result |
|---|---|
| Create market (360 s, 10 mUSDC deposit) | Market PDA **`59Equ5ae7x6qngq21CubGBtMx24w7UzTU2wp7VqgV3zh`**, marketId **29981051313584**, name `Cycle360 2026-12-03T02:37`. Tx `4z7d8aBn32cpFVvfQvmG1LAnnKBDetk2TR4PZtfcP8Cb76y21AUHNxjmUxxB2MjwaPVKZX65YrLc6vSvw71ttcVQ`, finalized slot 528876386. Link: https://pm-amm-devnet.vercel.app/market/29981051313584 |
| Buy YES 2 mUSDC | Tx `2PoCc5YkB8FNDUKJiEc8CBPgknqGrX9yaowWXsYpCSUybZpQooiGkkQCUg6FnTxsN2WDXoDTfXXGfaQRELPo2n43`, finalized slot 528876412. Bought **3.700606 YES**; YES price → 55.92% |
| Wait past endTs + 10 s | Polled every 15 s, ~370 s total |
| Resolve YES | Tx `26Fu2mys5yLd3TPTBov32kL59J5UpFwTkF2jRrip3jsXTKY7vuwfpy9aTLHWaYeNaQYH8mpVFWV8Psy77Wjqnn1e`, finalized slot 528877945 |
| Claim winnings | Tx `4NrhXDzUPqbgUEc3ey69MPdaMvBH9iUkFyxpoKJGNETfE8FhWWa5B7WCxeNar1pSYDABXgziQATrY4CLF3WWcuDM`, finalized slot 528877970. Final market state: `winningSide = 1` (YES) |
| Final balances | YES balance 0 (ATA closed by the program after claim — expected) · **mUSDC 936.770606** · **SOL 0.942872** |

**Balance check (proves the creator fee split works):** started 1,000 mUSDC.
Out: 50 deposit + 5 buy (quickstart market) + 10 deposit + 2 buy (cycle
market) = 67. Back: 3.700606 mUSDC from claiming 3.700606 YES at 1:1.
Expected without fees: 936.700606. Actual: 936.770606 — the extra **0.07
mUSDC is exactly the creator's 50% share of the 2% swap fee** (5 mUSDC buy
→ 0.05; 2 mUSDC buy → 0.02), paid automatically per trade because the
builder wallet is the market authority/creator. SOL spent on all fees so
far: 0.057128 (1.0 → 0.942872).

**Two fixes found while running it:**
1. `InvalidDuration` (6012) on the first attempt: the on-chain check is
   `end_ts > now + 300` (STRICT), so exactly 300 s fails. Fix: duration
   360 s in the robust script (name `Cycle360 ...`).
2. The program's `claim_winnings` handler ignores its `_amount` argument
   (verified in `reference/pm-amm/anchor/programs/pm_amm/src/instructions/claim_winnings.rs`):
   it burns ALL user YES+NO and pays the full winning balance at 1 USDC
   each — so the SDK's default amount=1 claims everything.

---

## 3. App install + dev-server render check — DONE ✅

- `npm install` in `app/`: OK, **1,374 packages in ~7 min** (deprecation
  warnings only).
- `.env.local` created from `.env.local.example` (devnet defaults).
- **One bug found and fixed:** first render was **HTTP 500** —
  `Module not found: Can't resolve 'fs'` from
  `./node_modules/@anchor-lang/core/dist/browser/index.js`, imported via
  `@pm-amm/sdk` in the client component `src/app/page.tsx`. Fix in
  `app/next.config.mjs`: webpack client fallback `{ fs: false }`. (The
  kit's "Next.js has a Buffer polyfill built in" note does not cover this;
  the Anchor browser bundle also pulls a node `fs` reference.)
- After the fix, dev server (`npm run dev`, http://localhost:3000):
  **HTTP 200 in ~10.4 s**, compiled 1,039 modules, no fatal errors.
  Rendered SSR content verified in the returned HTML: heading
  "Crypto price markets — auto-resolved by Pyth", burner-wallet explainer,
  and "Loading markets…" (the list itself loads client-side via
  `fetchAllMarkets` from devnet RPC — the read path was already proven in
  Phase 1). No `Failed to list markets` error in the HTML.
- Dev server left **running** (background, `npm run dev`, log
  `/tmp/pythmarkets-dev.log` — ephemeral; restart with `npm run dev` if needed).

---

## 4. Blocker RESOLVED ✅ + next steps

**Blocker (was):** builder wallet
`6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh` held 1,000 mUSDC and **0
SOL**. **Resolved 2026-12-03 ~09:32 WIB: Aldi sent 1 devnet SOL himself**
(tx `4MZ5giLHs3H9KawQ5okZqR3brYr9fB7iJdrKfz1m94zAEtvFpPrAirNcT3mLpUFYQJAjCyZXD9CBTD7aZT8uzvj1`,
slot 528875198). Balances after the cycle: **0.942872 SOL, 936.770606
mUSDC** — enough for many more markets (one market ≈ 0.028 SOL in fees).
**After the quickstart resolve + claim (§1.3, ~10:33 WIB): 0.94437095 SOL,
946.277146 mUSDC.**

**Next steps (Phase 2 steps 4–5, in order):**
1. Keeper service — poll every 15 s, read the fixed Pyth push account per
   feed (Phase 1 §3), resolve keeper-created markets at endTs by the Pyth
   rule (YES iff price > strike for "above"), never on stale price; key in
   server env only, manual-resolve fallback.
2. Creation form (keeper keypair creates price markets so they stay
   auto-resolvable) + transparency panel (feed, strike, Pyth price at
   endTs, resolve tx, explorer links).
3. Seed demo markets + real devnet trades (traction evidence for the
   PREDICT bounty), record the demo video, then public GitHub repo + submit
   before 9 Dec 04:00 WIB.
4. ~~Open item: the quickstart market still holds 9.50654 YES, ends ~03:36
   UTC — resolve + claim it once it ends~~ — **DONE 2026-12-03 ~10:33 WIB
   (§1.3): resolved YES, 9.50654 mUSDC claimed in full.**

**Do NOT:** re-claim the pm-AMM faucet for SOL (drip almost certainly off
on the server; wallet limit 1/hour, IP limit 5/day), retry the
BlastAPI/Alchemy curl probes (approval timed out — retry only if Aldi
asks), or touch Aldi's own SOL wallets.

---

## Appendix — facts recorded (no secrets)

| Item | Value |
|---|---|
| Builder wallet pubkey (devnet) | `6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh` |
| Builder wallet balances (after quickstart resolve + claim) | **0.94437095 SOL · 946.277146 mUSDC** (was 1 SOL · 1,000 mUSDC; SOL from Aldi's own devnet transfer, tx `4MZ5giLHs3H9KawQ5okZqR3brYr9fB7iJdrKfz1m94zAEtvFpPrAirNcT3mLpUFYQJAjCyZXD9CBTD7aZT8uzvj1`) |
| Key file | `quickstart/devnet-wallet.json`, chmod 600 (private key NEVER printed) |
| Quickstart market | **RESOLVED YES + CLAIMED** — PDA `FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv`, id 74121482975792, create tx `3zBhB9eDKiM8ickdPzrtJL2ofZ1sqQLsJmYzQoFN1uJ3mZoq4ArQiNbz249Ur2JZBkB8U6A1QzmRJrtr4CBtUjrR`, buy tx `tLyg6uiQxvV29GtnNRGV94sM79xxpxJ9D3wd77hSaLX69tsQwy4uo2Hr28kTa1Arq6QqjJ4f7M2Eu7hrXEEQTHw` (9.50654 YES for 5 mUSDC); resolve YES tx `oYYUFESNHtk1JWB517mYVepmDrCf6ABPEuNFyiskK9DbgbVD4CvUYRspqWNnp2sqSSxtzacmdBYUdiV9pQcyJMA` (slot 528890480, 03:33:35 UTC); claim tx `4kbaA7cjVE3j868vqMyaBbTBDPcNesyRi8cY1csRrbAXhBbJSwQPQzqyfi51xCAmQ8uUTroVwWUkuprCMx36K1XT` (slot 528890504, 03:33:40 UTC) — **9.50654 mUSDC recovered in full** |
| 300 s cycle | **COMPLETE** — market `59Equ5ae7x6qngq21CubGBtMx24w7UzTU2wp7VqgV3zh` (id 29981051313584); create `4z7d8aBn32cpFVvfQvmG1LAnnKBDetk2TR4PZtfcP8Cb76y21AUHNxjmUxxB2MjwaPVKZX65YrLc6vSvw71ttcVQ`; buy `2PoCc5YkB8FNDUKJiEc8CBPgknqGrX9yaowWXsYpCSUybZpQooiGkkQCUg6FnTxsN2WDXoDTfXXGfaQRELPo2n43` (3.700606 YES); resolve YES `26Fu2mys5yLd3TPTBov32kL59J5UpFwTkF2jRrip3jsXTKY7vuwfpy9aTLHWaYeNaQYH8mpVFWV8Psy77Wjqnn1e`; claim `4NrhXDzUPqbgUEc3ey69MPdaMvBH9iUkFyxpoKJGNETfE8FhWWa5B7WCxeNar1pSYDABXgziQATrY4CLF3WWcuDM` (3.700606 mUSDC back, side=YES) |
| Creator fee split | **VERIFIED on-chain**: +0.07 mUSDC earned automatically (50% of 2% fee on the two buys) |
| Robust send helper | `quickstart/send-robust.cjs` (sendRawTransaction + poll getSignatureStatuses; wss is broken through the proxy) — used by `buy-quickstart.cjs` + `cycle-300-robust.cjs` |
| App | `npm install` OK (1,374 pkgs) · dev server http://localhost:3000 · HTTP 200 |
| Fix applied | `app/next.config.mjs` webpack client fallback `{ fs: false }` |
| Devnet RPC faucet | CLOSED (410 Gone — use faucet.solana.com) |
| pm-AMM faucet SOL drip | 0 on our claim (likely unset server-side) |
