# Pyth Auto Predict — prediction markets auto-resolved by Pyth

Prediction markets on PREDICT pm-AMM (Solana **devnet only**) that resolve
**automatically** via the Pyth oracle. Hackathon: Solana "Perps &
Prediction Markets", submit before 9 Dec 2026 04:00 WIB.

## What it is

- **Market list** (`src/app/page.tsx`): live pm-AMM markets with YES%,
  plus a badge per market — *auto-resolve by keeper* or *manual-resolve* —
  and the Pyth rule (feed, strike, direction) when the market has one.
- **Creation form** (home page, `src/components/CreateMarketForm.tsx`):
  price markets (SOL/BTC/ETH, strike, above/below, 360 s / 1 h, deposit)
  and free-form binary markets. Created by the **keeper keypair** via
  `POST /api/create-market` — so the keeper holds `market.authority` and can
  auto-resolve price markets — or by your burner wallet, which the UI labels
  **manual-resolve** (only the creator key can resolve a market).
- **Market page** (`src/app/market/[id]/page.tsx`): Buy YES/NO with the
  burner wallet (`quoteSwap` + `minOutput`, 1% slippage), Claim winnings
  when resolved, and a **transparency panel**
  (`src/components/TransparencyPanel.tsx`): Pyth feed account, strike,
  direction, the exact rule, live Pyth price, price at resolution, resolve
  tx, creator fee.
- **Keeper** (separate service in `../keeper/`, built in parallel): polls
  every 15 s, reads the fixed Pyth push account per feed, resolves due
  keeper-created markets by the rule (YES iff price > strike for "above";
  a tie resolves NO), never on a stale price. Shared state lives in
  `../keeper/markets.json` — the app appends to it on creation, the keeper
  updates it on resolution.
- **Long Tail** (`/long-tail`, new Dec 2026 for the CoinGecko hackathon):
  CoinGecko-powered screener for Solana's long tail (mcap $100K–$100M,
  trending, gainers/losers, trending pools) + per-token risk panel
  (liquidity, FDV/mcap, 7d volatility, CoinGecko-vs-Pyth cross-check) +
  one-click bridge into the creation form (price market for Pyth-feed
  tokens, binary market otherwise) + tokenized-assets section. See
  `src/lib/coingecko.ts`, `src/app/api/coingecko/route.ts`,
  `src/components/LongTailScreener.tsx`, `TokenRiskPanel.tsx`,
  `TokenizedAssets.tsx`, `src/lib/prefill.ts`.

## Status (3 Dec 2026, ~10:45 WIB)

- `npm run build` **PASSES** (production build, see `APP-STATUS.md`).
- Dev server renders **HTTP 200** on home + market pages.
- Live end-to-end trade verified on devnet: market created via
  `POST /api/create-market`, 1 mUSDC YES bought by an ephemeral burner
  wallet (see `scripts/smoke-trade.cjs` + `scripts/smoke-result.json`).
- First live markets + full create → buy → resolve → claim cycle were
  proven in `../PHASE2-STEP1-3.md` (quickstart market + 360 s cycle market).

## Run

```bash
cd app
npm install
cp .env.local.example .env.local   # devnet defaults already filled in
npm run dev                          # http://localhost:3000
npm run build                        # production build check
```

### Env vars (`.env.local`)

| Var | Purpose |
|---|---|
| `NEXT_PUBLIC_RPC_URL` | Devnet RPC (default `https://api.devnet.solana.com`) |
| `NEXT_PUBLIC_PROGRAM_ID` | pm-AMM program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| `NEXT_PUBLIC_USDC_MINT` | Devnet mock USDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |
| `KEEPER_KEYPAIR_PATH` | **Server-only.** Path to the keeper keypair file (default `../quickstart/devnet-wallet.json`, the builder wallet). Alternative: `KEEPER_SECRET_KEY` (base58). Never `NEXT_PUBLIC_`, never commit the key file. |
| `KEEPER_REGISTRY_PATH` | Optional override for the market registry (default `../keeper/markets.json`). |
| `COINGECKO_API_KEY` | Optional. Free CoinGecko Analyst key for the Long Tail feature (higher rate limits). Public API works without it. Never commit a key. |
| `COINGECKO_API_BASE_URL` | Optional override (default `https://api.coingecko.com/api/v3`). |

## API routes (server-side only)

| Route | What it does |
|---|---|
| `POST /api/create-market` | Creates a market with the keeper keypair (`ix.initializeMarket` + `depositLiquidity`, sent via `sendRawTransaction` + `getSignatureStatuses` polling — HTTP-only, because websockets are broken through the egress proxy), appends it to `../keeper/markets.json`, returns `{ marketPda, marketId, endTs, tx }`. Validates: duration 360 s–7 d (on-chain rule is strictly > 300 s), deposit 1–1000 mUSDC, strike > 0. |
| `GET /api/registry[?marketId=…]` | Registry entries merged with live on-chain state (one batched RPC read). Derives `creator` (= on-chain authority) and `autoResolve` when the entry doesn't record them. |
| `POST /api/registry` | Records a market created outside this API route (e.g. by a burner wallet). Verified on-chain first (market exists, authority == claimed creator). Always `autoResolve: false`. |
| `GET /api/pyth?feed=SOL/USD` | Live Pyth push-feed price from the fixed sponsored account, with age/confidence and a `fresh` flag (age ≤ 120 s, verification 1, conf ≤ 50 bps). |
| `GET /api/coingecko?action=markets\|trending\|pools\|tokenized\|coin&id=…\|token-pools&mint=…` | CoinGecko data for the Long Tail feature (server-side proxy + 60 s cache; public API, no key required). `markets` = Solana ecosystem, `pools` = trending Solana on-chain pools, `tokenized` = tokenized-products, `coin` = per-token detail, `token-pools` = GeckoTerminal pools for one Solana mint. |

## Design notes

- Resolution is authority-only in pm-AMM: only `market.authority` (the creator
  key) can call `resolve_market`. The keeper holds that key server-side; the
  market page shows the feed, strike, Pyth price and resolve signature so
  anyone can verify the outcome.
- Pyth on devnet uses the **push model**: PriceUpdateV2 accounts owned by the
  receiver program `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`, same
  addresses on mainnet and devnet. The classic v1 oracle program
  (`FsJ3A3u2vn5cTVofAjvy6y5N5jJAznbvX7gYrQz6QZg`) is not deployed on devnet.
  Hermes price reads now require an API key (401 unauthenticated) — the app
  reads the on-chain push accounts directly instead.
- Fees: 2% on the USDC leg of every swap, split 50% protocol DAO / 50% market
  creator, paid per-trade into the creator's USDC account (no claim step).
- Markets: duration ≥ 300 s (strictly), names 1–64 bytes, `initialPriceBps`
  100–9900. Devnet RPC rate-limits (429) — poll ≥ 15 s, batch reads.
- The burner wallet is a devnet-only pattern (secret in localStorage). The
  trade/claim buttons use the SDK's `send.*` (websocket confirm) — fine in a
  real browser; the Node smoke test uses the HTTP-only robust send instead.
