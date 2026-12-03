# PHASE 1 — Solana "Perps & Prediction Markets" Hackathon

**Date:** 2026-12-03 (WIB) · **Deadline:** submit before 9 Dec 2026 04:00 WIB (8 Dec 16:00 ET)
**Workspace:** `~/workspace/goals/solana-perps-prediction-markets-hackathon/`
**Network:** Solana **devnet only**. No mainnet, no real funds. No wallet/private key exists for this task yet.

> **⚠️ HARD BLOCKER — READ FIRST**
> During the git-clone step a system execution-risk check failed: the cloned
> repo's content must NOT be run, checked out, extracted, installed, built,
> tested, imported, loaded or sourced, and its files must NOT be copied into
> home, config, a repository, PATH or tools. Plain file viewing is allowed.
>
> **Consequences:** the official quickstart run (`npm install`, `node
> index.cjs`), the full market cycle on devnet, and the app's `npm install` +
> dev-server verification are all **BLOCKED pending Aldi's explicit go-ahead**
> to run/install this third-party code. Everything below that is marked
> BLOCKED is waiting on that one confirmation — nothing else is missing.
> Do NOT work around this on your own authority.

---

## 1. Live market cycle — BLOCKED, no market exists yet

| Item | Status |
|---|---|
| Live market PDA | **none** — quickstart never ran |
| Create / buy / resolve / claim tx signatures | **none** |
| Explorer links | **none** |
| Cycle result | **not attempted** |

**Why:** blocked by the execution-risk notice above (quickstart `node
index.cjs` + `npm install` are runs of third-party code).

**Ready to run once approved** (all files already in place, read-only):
- `quickstart/index.cjs` + `package.json` — downloaded from
  `https://predict-pm-amm.dev/quickstart/` (read, never executed).
  Flow: load/create `./devnet-wallet.json` → faucet if < 50 mUSDC → SOL
  airdrop fallback if < 0.05 SOL → `createMarket { name, durationSecs: 3600,
  initialPriceBps: 5000, depositUsdc: 50 }` → buy YES 5 mUSDC
  (`amountIn` 5,000,000 raw; quote on 98%, `minOut = output × 0.99`) →
  prints price + link `https://pm-amm-devnet.vercel.app/market/<marketId>`.
- Then a second short market (duration 300 s): create → buy YES → wait past
  `endTs` → `resolveMarket` → `claimWinnings`, recording every signature.
- Security when it runs: `chmod 600` any key file; report only the public
  key, market PDA, tx signatures and `solscan.io/...?cluster=devnet` links.
  **Never print a private key or seed anywhere.**

---

## 2. Resolution mechanics — verified from docs + repo (read-only)

Sources: `https://predict-pm-amm.dev/llms.txt` (full), repo
`doc/api-reference.md` (327 lines), `HACKATHON.md`, `DEVNET.md`.

- **Program ID** (devnet + mainnet): `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
- **Devnet mock USDC mint** (6 decimals): `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`
- **Faucet:** `POST https://pm-amm-devnet.vercel.app/api/faucet
  {"wallet":"<pubkey>"}` → 1,000 mUSDC + SOL drip. 1 claim/wallet/hour,
  5/IP/day. Do not loop on it.
- **RPC:** `https://api.devnet.solana.com` — rate-limited (429). Batch reads,
  poll ≥ 15 s.

### (a) Who is the resolution authority?
The **market creator's key**. At `initialize_market` the program sets
`market.authority` = the signer wallet. It is stored in the Market account's
`authority` field. Bet vaults have a separate `resolver` field (default:
creator); only `resolveBetVault` resolves that market, and the vault PDA is
the launched market's authority.

### (b) `resolveMarket` — signer requirements and args
- `client.send.resolveMarket(market, "yes" | "no")`
- Ix builder: `client.ix.resolveMarket({ signer, market, side })` with
  `side = { yes: {} } | { no: {} }`.
- **Signer must equal `market.authority`** — nobody else can resolve.
- Only **after `endTs`**; rejected for group-attached markets (those resolve
  via cascade `resolve_group_leg`).

### (c) `createMarket` args — any authority/resolver field?
**No.** `CreateMarketInput { name, durationSecs, initialPriceBps?,
depositUsdc? }` — there is no authority/resolver field; authority is
implicitly the signer wallet. On-chain:
`initialize_market(market_id, end_ts, name, initial_price_bps)`.
**Consequence for the product:** the keeper can only auto-resolve markets
*it* created. A market created by a user's burner wallet can NOT be resolved
by the keeper — the keeper keypair must be the creator.

### (d) Creator fee share — how paid/claimed
- **2% swap fee on the USDC leg**, split **50% protocol DAO**
  (`4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph`) / **50% market creator**
  (`market.authority`).
- Paid **per trade, automatically**, into the creator's USDC ATA by
  `ix.swap` / `send.swap` (`daoUsdc` + `creatorUsdc` derived accounts).
  **No separate claim step.**
- When the swapper IS the creator, `creator_usdc` is omitted (null) so they
  keep their half.
- `claimWinnings` pays exactly **1 USDC per winning token, no fee**.

### (e) Minimums
- Market duration **≥ 300 s** (`endTs` in [now+300 s, now+50 y]).
- Vault commit window **≥ 60 s**; min commit **1 USDC**.
- Names 1–64 bytes; `initialPriceBps` 100–9900 (0 = 50/50).
- Group legs 2–32; vault-group legs 2–8.

### Gotchas (from docs, verified by reading)
- Node ESM vs CJS: use `require()` / `.cjs` — `@anchor-lang/core` is CJS;
  named `BN` import fails under raw Node ESM.
- Browser needs a Buffer polyfill (Next.js has one). Keep ONE copy of
  `@solana/web3.js`.
- `send.*` takes USDC in **human** units **except** `send.swap` /
  `send.redeemPair`, which take **raw 6dp micro-units**; `ix.*` builders
  always raw.
- `estimateSwapOutput` is fee-unaware — quote on 0.98× input for `minOutput`.
- Stored reserves date from `lastAccrualTs` — rescale via `marketState`
  (`L_eff = L0·sqrt(T−t)`).
- `fetchAllMarkets(443)` filters to the current Market layout; ~46 expired
  test markets sit on devnet — filter on `endTs` / `resolved`.

---

## 3. Pyth on devnet — VERIFIED LIVE (push model)

### Model: Pyth push, NOT Hermes, NOT classic v1
- **Solana Receiver program:** `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`
  — exists on devnet, executable, owner BPFLoaderUpgradeable. Same address
  on mainnet + devnet.
- **PriceUpdateV2 account layout** (official Solana docs): 134 bytes total —
  discriminator 8 B (`22f123639d7ef4cd`), `write_authority` 32 B,
  verification level u8 @ byte 40 (1 = Full), then PriceFeedMessage @ 41:
  `feed_id` 32 B, `price` i64 @ 73, `conf` u64 @ 81, `exponent` i32 @ 89,
  `publish_time` i64 @ 93.
- **Hermes is NOT usable for the keeper:** `/v2/price_feeds` still works
  unauthenticated (feed-ID lookup), but `/v2/updates/price/latest` →
  **HTTP 401** (API key required since the 2026-08-26 Pyth Core cutover);
  `/v2/latest_price_feeds` → 404 (wrong path).
- **Classic v1 oracle is DEAD on devnet:** program
  `FsJ3A3u2vn5cTVofAjvy6y5N5jJAznbvX7gYrQz6QZg` → `getAccountInfo` returned
  **null twice** (slots 528818886, 528818929). Do NOT use
  `@pythnetwork/client`. The documented "classic" accounts are misleading:
  `H6ARHf6...` (SOL) is a bare System Program account, space 0, ~1.99 SOL
  (its address is just base58 of the SOL feed-ID bytes);
  `3m1y5h2u...` (BTC) has matching magic but garbage fields (see below).

### Feed IDs (canonical, from Hermes `/v2/price_feeds`)
| Feed | Feed ID (hex) |
|---|---|
| SOL/USD | `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` |
| BTC/USD | `e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43` |
| ETH/USD | `ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace` |
| USDC/USD (control) | `eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a` |

### Live price reads (devnet, 2026-12-03 ~05:58 WIB, via RPC `getProgramAccounts` + local decode)
| Feed | Sponsored push account | Price | Publish age | Verif | Verdict |
|---|---|---|---|---|---|
| SOL/USD | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` | **$71.31610582** | 106 s | 1 (Full) | **LIVE** |
| BTC/USD | `3YS63W2VRk5WhNfjmDd2j1bzPCVcBTXWJs5AFvcN1G4N` | **$59,154.83** | 84 s | 1 (Full) | **LIVE** |
| ETH/USD | `42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC` | **$1,657.06** | 169 s | 1 (Full) | **LIVE** |
| USDC/USD | `Dpw1EAVrSB1ibxiDQyTAW6Zip3J4Btk2x4SgApQCeFbX` | $0.999793 | 2,907 s (~48 min) | 1 | stale-ish, control only |

Backups (second fresh account per feed, same scan): SOL
`6bWEn5B8eJCRAek5acd3R7d4Sx3e7JWvt84srqqfYgt` ($71.351, 131 s); BTC
`4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo` ($59,128.99, 115 s); ETH
`4Ruku1Seg5iaUQT9pQmbfR9RB1r4iYWmiZhrh9A2idwo` ($1,657.74, 224 s).
SOL account matches the published `7UVimf...jLiE` sponsored address.
CoinGecko cross-check same hour: SOL $71.32, BTC $59,162, ETH $1,657.38 —
on-chain prices agree within ~0.1%.

**Critical keeper rule:** the SOL/USD feed has **64,756** PriceUpdateV2
accounts (mostly ancient ephemeral pull accounts; oldest publish Dec 2023;
age buckets: 1 <2 min, 1 <1 h, 5 <1 d, 387 <1 w, 64,362 older). BTC: 42,108
accounts. ETH: 3,503. The keeper MUST read the **specific sponsored
account address** above, never scan for the feed per tick.

### The garbage-exponent trap (found the hard way)
The "classic" BTC account `3m1y5h2...` has magic `0xa1b2c3d4` but
`exponent = 1308233121` and a garbage timestamp (age −80 trillion days) —
it is NOT a live price account. `10 ** 1308233121` tries to build a
1.3-billion-digit integer and spins CPU forever; that is why three earlier
decode commands hung (each killed after 2–8 min of 100% CPU). **Guard
added everywhere:** reject any Pyth exponent outside [-18, 0]
(`app/src/lib/pyth.ts`, `pyth-devnet-check.py`). In JS the same guard
prevents an `Infinity` price slipping past the confidence check.

Helper script (stdlib-only, no installs): `pyth-devnet-check.py` — fixed
`dataSize` filter 141 → **134** and the exponent guard. Raw scan data in
`/tmp/sol-push2.json`, `/tmp/btc-push.json`, `/tmp/eth-push.json` (ephemeral).

---

## 4. App scaffold — written, NOT installed/run (blocked)

Location: `app/` (Next.js 14, React 18, TypeScript).

| File | What it is |
|---|---|
| `package.json` | Next 14, React 18, `@pm-amm/sdk ^0.2.0`, `@solana/web3.js ^1.98`, wallet-adapter, `bs58`, `buffer` |
| `tsconfig.json`, `next.config.mjs`, `.env.local.example` | Config + devnet defaults |
| `src/lib/constants.ts` | Program ID, mUSDC mint, RPC, `PYTH_FEEDS` — **SOL/BTC/ETH/USDC account addresses now filled with the verified sponsored accounts above** |
| `src/lib/pyth.ts` | `decodePriceUpdateV2` + `readPythPrice` (maxAge 120 s, maxConfidence 50 bps, verification-level check, exponent guard) |
| `src/lib/keeper.ts` | Keeper skeleton: `MarketRule`, `loadKeeperKeypair` (server env `KEEPER_SECRET_KEY`), `makeKeeperClient`, `resolveDueMarkets` (poll, check resolved/authority/endTs, read Pyth, resolve YES iff price>strike for "above", skip on unusable price, never double-resolve) + feed re-discovery fallback note |
| `src/lib/pm-amm-helpers.ts` | Downloaded from `predict-pm-amm.dev/helpers/` — `marketState`, `quoteSwap`, `minOutput`, `fetchMarkets` |
| `src/hooks/burner.ts`, `src/hooks/useBurnerWallet.ts` | Burner-wallet kit from `predict-pm-amm.dev/burner/` (`burner.ts` moved to `src/hooks/` to match the hook's `./burner` import) |
| `src/components/BurnerBar.tsx` | Burner wallet bar |
| `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` | Market list: `fetchAllMarkets(443)`, filter `!resolved && endTs > now`, YES% via `marketState` |
| `src/app/market/[id]/page.tsx` | Detail + Buy YES/NO via burner client + `quoteSwap`/`minOutput` + Claim winnings when resolved |
| `README.md` | Run instructions + blocked status |

**Status:** no `node_modules`, no build output. `npm install` + dev-server
render check are **BLOCKED** (same execution-risk notice as §1). The
"list markets + trade" path is written but unverified until install/run is
approved. Reference clone: `reference/pm-amm/` (read-only, unmodified).

---

## 5. Recommended product spec for Phase 2

### Name options
1. **PythMarkets** — clearest: the oracle is the differentiator; judges get
   it in one word.
2. **AutoMarkets** — emphasizes self-resolution; the keeper is the feature.
3. **TruePrice Markets** — positions on "the price, settled by the price
   itself". (Fallback if 1–2 feel too generic.)

### Feature list (priority order)
1. **Market list + detail with live YES/NO prices** (`marketState`,
   `fetchAllMarkets`, filter expired/resolved) — the page judges land on.
2. **Burner wallet, one-click trade** — faucet mUSDC in-app, buy YES/NO in
   one tap, no wallet install. This is the demo path.
3. **Keeper-created price markets** — SOL/BTC/ETH "above/below $X at time
   T", created by the keeper keypair so it holds authority, auto-resolved
   at endTs from the Pyth push feed.
4. **Claim winnings, one click** — `claimWinnings` when resolved.
5. **Creator fee display + my markets** — show the 2% fee split and the
   creator's earned share (visible incentive to create markets).
6. **Market creation form for judges** — custom strike / duration / deposit,
   created by the keeper keypair (so it stays auto-resolvable) or clearly
   labelled manual-resolve if created by the user's wallet.
7. **Resolution transparency panel** — feed, strike, Pyth price at endTs,
   resolve tx signature, on-chain verification note.
8. **Polish + demo video** — mobile layout, loading/empty states, 60–90 s
   walkthrough (list → trade → wait → auto-resolve → claim).

### Keeper design
- **Keypair:** a server-side keypair (`KEEPER_SECRET_KEY` env, never in the
  browser, never committed). It **creates** every auto-resolved market, so
  it is `market.authority` — the only key that can call `resolveMarket`.
  Markets created by anyone else are out of the keeper's reach by design.
- **Poll loop:** every **15 s** (devnet RPC 429 limit), list registry
  markets with `endTs` passed and `resolved == false`.
- **Price read:** fixed sponsored push account per feed (see §3); require
  verification level 1, age ≤ 120 s, confidence ≤ 50 bps. If the account
  goes stale, re-run the memcmp scan (receiver program, offset 41) and
  switch to the freshest verified account — never scan per tick.
- **Decision:** YES wins iff price > strike ("above") or price < strike
  ("below") at/after endTs; a tie resolves NO by convention (documented on
  the market page).
- **Safety:** re-check `resolved` and authority immediately before sending;
  one tx per market; log market, price, side, signature; **never resolve
  on a stale/unusable price — skip and retry next tick**; never double-resolve.
- **Fallback:** keeper health check + a manual-resolve button (same keypair)
  if the keeper is down at endTs.

### Top 3 risks
1. **Execution-risk blocker (§1) is the critical path.** No live market, no
   install, no rendered demo until Aldi explicitly approves running the
   third-party quickstart/app code. If approval never comes, Phase 1's live
   proof stays empty and the submission has no working demo. Mitigation:
   ask for the decision now; the ask is narrow (run `npm install` + `node
   index.cjs` on devnet, devnet-only, no real funds).
2. **Keeper = single trust anchor.** Resolution is authority-only, so whoever
   holds the keeper key decides outcomes; a leaked key or a keeper outage
   at endTs leaves markets unresolved or, worse, mis-resolved. Mitigation:
   key in server env only, health monitoring, manual-resolve fallback, and
   full on-chain transparency (feed/strike/price/signature on the market
   page so anyone can audit the outcome).
3. **Devnet fragility.** Public RPC 429s, faucet caps (1/wallet/hour,
   5/IP/day), Pyth sponsored accounts can rotate or go stale, and ~46
   expired test markets clutter listings. Mitigation: poll ≥ 15 s, batch
   reads, feed re-discovery fallback, keeper skips rather than mis-resolves,
   and filter listings on `endTs`/`resolved`.

---

## Appendix — files & status

| Path | Status |
|---|---|
| `PHASE1.md` (this file) | Done |
| `reference/pm-amm/` | Cloned read-only (`git clone --depth 1 https://github.com/sparkfun-labs/pm-amm.git`); never modified, never executed |
| `quickstart/index.cjs`, `quickstart/package.json` | Downloaded read-only; **never executed** |
| `pyth-devnet-check.py` | Done + fixed (dataSize 134, exponent guard) |
| `decode-classic.py` | Scratch decode for the classic BTC account (garbage verdict) |
| `app/` | Scaffold written; **no install, no build, no dev server yet** |
| `GOAL.md` | Goal notes |

**Next steps (Phase 2, in order):** (1) Aldi approves running the
quickstart + app install → (2) run quickstart, create the first live market,
record PDA + signatures → (3) full 300 s market cycle (create → buy → resolve
→ claim) → (4) `npm install` + dev-server render check of list/trade path →
(5) build the keeper service + creation form + transparency panel → (6) demo
video + submit before 9 Dec 04:00 WIB.

---

## Phase 2 progress — steps 1–3 (2026-12-03 ~09:11 WIB)

Full record: [`PHASE2-STEP1-3.md`](PHASE2-STEP1-3.md). Approval received
("Ya, jalankan — devnet saja", Aldi ~08:40 WIB).

- **Step 3 DONE:** app `npm install` OK (1,374 packages); dev server on
  http://localhost:3000 renders **HTTP 200** (one fix: webpack client
  fallback `{ fs: false }` in `next.config.mjs` — Anchor's browser bundle
  pulls node `fs`, otherwise the home page 500s).
- **Steps 1–2 PARTIAL / BLOCKED on devnet SOL:** builder wallet
  `6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh` holds **1,000 mUSDC but
  0 SOL** (faucet claim OK; `NODE_USE_ENV_PROXY=1` is required — Node fetch
  ignores proxy env otherwise). Public devnet RPC faucet is **CLOSED**
  (410 Gone — use faucet.solana.com); pm-AMM faucet SOL drip returned 0
  (likely unset server-side); Ankr needs an API key; BlastAPI/Alchemy
  airdrop probes timed out (approval gate — do not retry unless Aldi asks).
  No market exists yet; `cycle-300.cjs` is written and ready to run the
  moment ≥ ~0.05 SOL lands in the builder wallet.
- **Next step (needs parent/Aldi):** get devnet SOL via faucet.solana.com
  in a browser (fastest), or a free Helius/OrbitFlare signup, or ask
  Telegram @mathis_btc — then re-run quickstart + the 300 s cycle.
