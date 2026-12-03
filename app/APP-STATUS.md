# APP-STATUS — Pyth Auto Predict (Phase 2, steps 4–5: creation form + transparency panel + burner wiring)

**Date:** 2026-12-03 ~10:55 WIB · **Network:** Solana devnet only · **Deadline:** submit before 9 Dec 2026 04:00 WIB

## What was built

### 1. Creation form (home page) — `src/components/CreateMarketForm.tsx`
- **Price market:** Pyth feed picker (SOL/BTC/ETH), strike input, above/below
  direction, duration picker (360 s / 1 h), deposit input (default 10 mUSDC).
- **Binary market:** custom question (name, 1–64 bytes) + initial YES%.
- **Creator choice:** keeper (via API route) or own burner wallet.
  Keeper-created price markets are labelled **auto-resolve by keeper**;
  burner-created markets (and binary markets) are labelled
  **manual-resolve** — only the creator key can call `resolveMarket`.
- Home-page market rows now show the Pyth rule + auto/manual badge, merged
  from `GET /api/registry`.

### 2. API routes (server-side only)
| Route | Purpose |
|---|---|
| `POST /api/create-market` | Creates the market with the keeper keypair (`ix.initializeMarket` + `depositLiquidity`), sent via `sendRawTransaction` + `getSignatureStatuses` polling (HTTP-only — the SDK's `sendAndConfirm` uses websockets, broken through the egress proxy). Appends to `../keeper/markets.json`. Validates duration 360 s–7 d (on-chain rule is strictly > 300 s), deposit 1–1000 mUSDC, strike > 0, name 1–64 bytes. |
| `GET /api/registry[?marketId=…]` | Registry entries merged with live on-chain state (one batched RPC read). Derives `creator` (= on-chain authority) and `autoResolve` when the entry doesn't record them, and flattens the keeper's nested `resolution` object (`price`/`tx`/`side`) into `resolvePrice`/`resolveTx`/`resolvedSide`. |
| `POST /api/registry` | Records a burner-created market (verified on-chain first: market exists, authority == creator). Always `autoResolve: false`. |
| `GET /api/pyth?feed=SOL/USD` | Live Pyth push-feed price from the fixed sponsored account, with age/confidence + `fresh` flag (age ≤ 120 s, verification 1, conf ≤ 50 bps). |

### 3. Transparency panel (market page) — `src/components/TransparencyPanel.tsx`
Resolver (keeper auto vs manual) · creator/authority · Pyth feed account ·
strike · direction · exact rule (YES iff price > strike for "above"; tie → NO)
· **live Pyth price** (polled every 30 s, stale warning) · price at resolution
+ resolve tx once resolved · creator fee (2% swap fee, 50/50 DAO/creator,
paid per trade) · create-tx + market-account explorer links. Markets not in
the registry are labelled as such (created outside this app, manual-resolve).

### 4. Burner wallet — already wired, verified end-to-end
`BurnerBar` + Buy YES/NO (`quoteSwap` + `minOutput`, 1% slippage) + Claim
winnings were in the scaffold; this phase verified them live (see below).
Trade/claim buttons use the SDK's `send.*` (websocket confirm) — fine in a
real browser; the Node smoke test uses the HTTP-only robust send instead.

### 5. Shared libs added
- `src/lib/registry.ts` — registry load/append (atomic write, preserves the
  keeper's `{ version, markets, updated }` envelope and every extra field on
  existing entries; normalizes `createdTx` → `createTx`, ISO `createdAt`).
- `src/lib/send-robust.ts` — TS port of `../quickstart/send-robust.cjs`.
- `src/lib/keeper-key.ts` — loads the keeper keypair from
  `KEEPER_KEYPAIR_PATH` (default `../quickstart/devnet-wallet.json`) or
  `KEEPER_SECRET_KEY`. Server-only; the key is never logged or bundled.

## Verified (all devnet)

- **`npm run build` PASSES** (production build, run twice after all changes;
  `next build` — routes `/`, `/market/[id]`, `/api/create-market`,
  `/api/pyth`, `/api/registry`). Note: do NOT run `next build` while `next dev`
  is running — they share `.next/` and the build corrupts the dev server
  (home 500s until the dev server is restarted).
- **Dev server HTTP 200** on `/` (form renders: "Create a market", feed
  picker, manual-resolve labels) and on `/market/44039100724933` (BurnerBar
  renders; trade/panel content loads client-side).
- **`GET /api/pyth?feed=SOL/USD`** → SOL $71.06, age 23 s, `fresh: true`.
- **`POST /api/create-market`** (live) → market **CNE3boxu6Bo3moBDhnBxiyysLsnjGfGdAz5oU1cyvCs2**,
  id **44039100724933**, "SOL/USD above $71 (6m)", create tx
  `4kJUCeda6zYYKKvYNv8ovVhvf1wrnffQ5K7dwJ84ZrC7obcgU42TsSNs5fRxCnCwRiSatTMYfn6AcMwobF2AUaLt`,
  appended to `../keeper/markets.json` (keeper's existing entry untouched).
- **Smoke test** `scripts/smoke-trade.cjs` (result: `scripts/smoke-result.json`) —
  ephemeral burner `6tv2n3ky8dDEG1CjTPikxh8jn4L5VWqv38if6qRn9Dje`:
  faucet 1,000 mUSDC + 0 SOL (sig `5v66JQ5z…`), 0.03 SOL top-up from the
  builder wallet (sig `2iust685g…`), **buy 1 mUSDC YES → 1.857629 YES**
  (quote 1.858072, fee 0.02, minOut 1% slippage), tx
  `5EKTGEJU4yp8c6LjXxxvokj2oPnhVLtnFrjumWAPdu78R3LMcG9ARJ3LKZDGFpuc2Gi9ZoXjwVQxyGAPGW9bFQtv`,
  YES 50.00% → 55.50%. **The keeper resolved the market itself** (YES,
  Pyth $71.23313369 > $71 strike, resolve tx
  `59fx1EGUZcYZETCm2SwpHCjHPy4hkpMdAmKgMrWKcQotsDG1kLwi78rNSJWj21FU7mhxi8mWav9yMcZTcEbvhjev`)
  — proving keeper + registry + app work together. **Claim: 1.857629 mUSDC
  back in full** (1,000 → 1,000.857629 mUSDC), tx
  `2GFtXwSXsQu7cykwqkHVcC3c38CjtAPGqzhrbEySckBPvDRM6snnzGH2NdDxFz8tepnvBtPRCTQPdgeu5piB8hL6`,
  YES ATA closed by the program. Full create → buy → resolve → claim loop
  verified through the app's own helpers.
- Registry GET for that market returns `resolvePrice` $71.23313369,
  `resolveTx`, `resolvedSide: "yes"`, `onchain.resolved: true`.

## How to run

```bash
cd app
npm install
cp .env.local.example .env.local   # KEEPER_KEYPAIR_PATH=../quickstart/devnet-wallet.json
npm run dev                          # http://localhost:3000
npm run build                        # production build check (stop `next dev` first)
NODE_USE_ENV_PROXY=1 node scripts/smoke-trade.cjs <marketPda> <marketId> [strike] [direction]
```

## What was NOT browser-tested
No real browser was driven (subagent has no live-browser access). Verified
instead via `next build` + HTTP checks + the Node smoke test, which reuses
the exact UI helpers (`quoteSwap`/`minOutput`/`marketState`, compiled from
`src/lib/pm-amm-helpers.ts`). Still untested in a real browser: clicking
Buy YES/NO and Claim in the page UI, the burner faucet auto-fund flow, and
the burner-created market path in the form (it uses the SDK's `send.*`
websocket confirm, which works in a normal browser but cannot be exercised
from this VM). The keeper-created path (the default) is fully verified live.

## Notes / gotchas found
- The keeper service (parallel agent) writes the registry as an envelope
  `{ version, markets, updated }` with its own entry fields (`createdTx`,
  `resolution: { price, tx, side }`, `status`). The app preserves that shape
  on append and normalizes on read — do not "simplify" either side's schema
  without coordinating.
- The keeper picked up the app-created market from the shared registry and
  resolved it within ~2 min of expiry — the intended integration works.
- `next build` while `next dev` runs corrupts the dev server (shared
  `.next/`); restart the dev server after a build.
- The pm-AMM faucet drips 0 SOL for player wallets; the smoke test tops up
  the ephemeral burner with 0.03 devnet SOL from the builder wallet.
