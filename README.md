# PythMarkets

**Crypto price prediction markets on the PREDICT pm-AMM, resolved automatically by the Pyth oracle — Solana devnet.**

Built for the Solana **"Perps & Prediction Markets" hackathon 2026** (submissions close 8 Dec 2026, 16:00 ET / 9 Dec 2026, 04:00 WIB).

> **Devnet only. No real funds.** All markets, tokens (mUSDC) and SOL in this repo are Solana devnet test assets.

## What it is

PythMarkets lets anyone create and trade a crypto price market — e.g. *"SOL above $71 in 6 min?"* — and have it **resolved automatically, on-chain, by the Pyth price feed**. No admin, no manual settlement, no trusted resolver: the market's rule (feed + strike + direction) is fixed at creation, and a keeper resolves it the moment the market ends, using the live Pyth price.

The gap it fills: on pm-AMM today, markets are created and resolved manually by whoever holds the creator key. PythMarkets makes resolution **automatic and verifiable** — anyone can check the feed, the strike, the price at resolution time and the resolve transaction.

## The differentiator: automatic Pyth resolution

1. **Create** a price market with a rule: feed (SOL/USD, BTC/USD, ETH/USD), strike price, direction (`above` / `below`), duration.
2. **Trade** YES/NO shares against the pm-AMM pool (burner wallet in the browser, one click).
3. **Resolve automatically**: the keeper polls Pyth every 15 s. At `endTs` it reads the Pyth push price account for the feed and resolves the market — YES iff price > strike for `above` (a tie resolves NO). It never resolves on a stale price (max age 120 s, max confidence 50 bps, verification-level check, exponent guard).
4. **Claim**: winners claim 1:1 in mUSDC. Creator fee is 2% of volume, split 50/50, paid automatically per trade.

Only markets the keeper created can be auto-resolved (pm-AMM gives `resolveMarket` authority to the creator key) — the UI labels every market *auto-resolve by keeper* or *manual-resolve* so this is transparent.

## Long Tail — CoinGecko hackathon track (built Dec 2026, NEW)

**New feature, built from 1 Dec 2026 for the CoinGecko Long Tail hackathon (Superteam Earn, track: Trading & Financial Markets; submissions close 15 Dec 2026 23:59 UTC).** It is a clearly separate feature on top of the original PythMarkets app: a CoinGecko-powered screener for Solana's long tail, with a one-click bridge into the prediction markets above.

- **Screener (`/long-tail`, `src/app/long-tail/page.tsx`)**: Solana-ecosystem tokens from CoinGecko — long tail (market cap $100K–$100M, stablecoins excluded), trending, top gainers/losers 24h, and trending on-chain pools (liquidity, FDV, 24h volume). Data refreshes every 60 s.
- **Risk panel (`src/components/TokenRiskPanel.tsx`)**: per-token risks — thin on-chain liquidity (best GeckoTerminal pool reserve), FDV/market-cap dilution, 7-day volatility, 24h range — plus a CoinGecko-vs-Pyth price cross-check (in bps) for tokens with a Pyth feed.
- **Screener → Predict bridge**: tokens with a Pyth feed (SOL/BTC/ETH) prefill a *price market* (auto-resolved by the keeper from Pyth); every other token prefills a *binary market* (manual-resolve — labelled as such, since no oracle can settle it automatically). The home-page creation form picks up the prefill via sessionStorage (`src/lib/prefill.ts`).
- **Tokenized assets (`src/components/TokenizedAssets.tsx`)**: real-world assets as tokens (CoinGecko `tokenized-products` category) — the other end of the long tail.

### How CoinGecko API is used

All market data on `/long-tail` comes from the CoinGecko API — it is core to the feature, not decoration: `/coins/markets` (Solana ecosystem + tokenized-products), `/search/trending`, `/onchain/networks/solana/trending_pools`, `/coins/{id}`, and GeckoTerminal `/networks/solana/tokens/{mint}/pools` for per-token liquidity. Served through a server-side proxy (`src/app/api/coingecko/route.ts`, client in `src/lib/coingecko.ts`) with a 60 s in-memory + CDN cache, because the public API rate-limits aggressively. The public API needs no key; an optional free Analyst key (`COINGECKO_API_KEY` in `.env.local`, never committed) raises the limit. CoinGecko attribution is shown wherever its data appears.

### How Solana is used

Solana is the settlement layer: the bridge creates a real market on the PREDICT pm-AMM program (devnet), tradeable with the burner wallet and resolved by the Pyth oracle (price markets) or manually (binary markets). Everything stays on devnet — paper trading only, no real funds.

Live app: https://pyth-markets.vercel.app/long-tail
Demo video (1:50): https://youtu.be/Ic73kCF0Zt8
![Long Tail screener](docs/long-tail-screener.png)
![Token risk panel](docs/long-tail-risk.png)
![Screener to Predict home](docs/long-tail-home.png)

## Architecture

```
                         ┌─────────────────────────────┐
                         │  Pyth Network (devnet)      │
                         │  push price accounts        │
                         │  SOL/USD · BTC/USD · ETH/USD│
                         └──────────────┬──────────────┘
                                        │ readPythPrice
                                        ▼
┌──────────────┐   createMarket    ┌──────────────┐
│  Next.js app │ ────────────────► │  PREDICT     │
│  app/        │   buy / claim     │  pm-AMM      │
│  (browser +  │ ◄──────────────── │  program     │
│  API routes) │   fetchAllMarkets │  devnet      │
└──────┬───────┘                   └──────┬───────┘
       │ markets.json (shared registry)   │ 2% creator fee
       ▼                                  ▼
┌──────────────┐   resolveMarket   ┌──────────────┐
│  Keeper      │ ────────────────► │  Solana      │
│  keeper/     │   (authority =    │  devnet      │
│  polls Pyth  │    creator key)   │  mUSDC mint  │
│  every 15 s  │                   └──────────────┘
└──────────────┘
```

| Component | What it does |
|---|---|
| `app/` | Next.js 14 app: market list (live YES% + auto/manual badge), creation form (price markets + free-form binary), market page (buy YES/NO, claim, transparency panel), API routes (`/api/create-market`, `/api/registry`). Burner wallet in the browser — judges can trade in one click. |
| `keeper/` | Node service (`keeper.cjs`): polls Pyth every 15 s, resolves due keeper-created markets by the rule, claims winnings. Shared state in `keeper/markets.json`. Run: `npm install && npm start` (or `npm run once`). |
| `quickstart/` | Proven scripts that built the first live markets end-to-end: create → buy → resolve → claim (`cycle-300-robust.cjs`, `index.cjs`, `send-robust.cjs` + check/verify helpers). |
| `PHASE1.md` | Research + verification log: Pyth devnet model (push, not Hermes/classic v1), pm-AMM program, resolution authority rules. |
| `PHASE2-STEP1-3.md` | Build log: first live market, full 360 s cycle, app render, keeper proof — with transactions and slots. |

Key facts (devnet):

- **pm-AMM program:** `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
- **mUSDC mint:** `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`
- **Pyth SOL/USD feed:** `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` (feed account `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`)
- **Builder/keeper wallet (devnet):** `6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh`

## How to run locally

Prerequisites: Node.js 20+, npm. Devnet only — never point this at mainnet.

```bash
# 1. App
cd app
cp .env.local.example .env.local   # devnet values only; never commit secrets
npm install
npm run dev                        # http://localhost:3000

# 2. Keeper (separate terminal; needs the builder keypair)
cd keeper
npm install
KEEPER_KEYPAIR_PATH=../quickstart/devnet-wallet.json npm start

# 3. Quickstart — full market cycle on devnet (create → buy → resolve → claim)
cd quickstart
npm install
node cycle-300-robust.cjs
```

Notes:

- The keeper keypair (`KEEPER_KEYPAIR_PATH`, default `../quickstart/devnet-wallet.json`) is the **builder wallet that creates the markets** — it holds `market.authority`, which is what makes auto-resolution possible. It is server-only, never committed (see `.gitignore`), and never printed or logged.
- The app also works without a keeper: markets created from the burner wallet are labelled *manual-resolve*.
- Faucets: devnet SOL from https://faucet.solana.com, mUSDC from the pm-AMM faucet. RPC via `https://api.devnet.solana.com` (or your own devnet RPC).

## Live demo markets (devnet, verified on-chain)

All four markets below were created, traded, resolved and claimed on 2026-12-03. Links open the pm-AMM devnet UI; transactions open Solscan (devnet).

| Market | Result | Link |
|---|---|---|
| **"SOL above $71 in 6 min?"** — first live market, id `74121482975792`, PDA `FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv` | Resolved **YES**, claimed 9.50654 mUSDC | [Market](https://pm-amm-devnet.vercel.app/market/74121482975792) · [Resolve tx](https://solscan.io/tx/oYYUFESNHtk1JWB517mYVepmDrCf6ABPEuNFyiskK9DbgbVD4CvUYRspqWNnp2sqSSxtzacmdBYUdiV9pQcyJMA?cluster=devnet) · [Claim tx](https://solscan.io/tx/4kbaA7cjVE3j868vqMyaBbTBDPcNesyRi8cY1csRrbAXhBbJSwQPQzqyfi51xCAmQ8uUTroVwWUkuprCMx36K1XT?cluster=devnet) |
| **Cycle-360 market** — id `29981051313584`, PDA `59Equ5ae7x6qngq21CubGBtMx24w7UzTU2wp7VqgV3zh` | Bought 3.700606 YES for 2 mUSDC, resolved **YES**, claimed 3.700606 mUSDC | [Market](https://pm-amm-devnet.vercel.app/market/29981051313584) · [Create tx](https://solscan.io/tx/4z7d8aBn32cpFVvfQvmG1LAnnKBDetk2TR4PZtfcP8Cb76y21AUHNxjmUxxB2MjwaPVKZX65YrLc6vSvw71ttcVQ?cluster=devnet) · [Resolve tx](https://solscan.io/tx/26Fu2mys5yLd3TPTBov32kL59J5UpFwTkF2jRrip3jsXTKY7vuwfpy9aTLHWaYeNaQYH8mpVFWV8Psy77Wjqnn1e?cluster=devnet) |
| **Keeper market** — id `139139785637614`, PDA `AemVvpcsNzA3zsW6y66ytDnrj319sVVghs59K7i3SqG6`, "SOL above $71 in 6 min?" | Auto-resolved **YES** by the keeper at Pyth price 71.10815894, claimed | [Market](https://pm-amm-devnet.vercel.app/market/139139785637614) · [Resolve tx](https://solscan.io/tx/gThBB34UuPYQaHCDFaVqimjj2xi2tyx3qdQNrtfApgqBbDYbBJY8TWj2syQeZU3o3FgvPx3ESCoghnF6zYyM12H?cluster=devnet) |
| **Smoke-test market** — id `44039100724933`, PDA `CNE3boxu6Bo3moBDhnBxiyysLsnjGfGdAz5oU1cyvCs2`, "SOL/USD above $71 (6m)" | Auto-resolved **YES** by the keeper at Pyth price 71.23313369 | [Market](https://pm-amm-devnet.vercel.app/market/44039100724933) · [Resolve tx](https://solscan.io/tx/59fx1EGUZcYZETCm2SwpHCjHPy4hkpMdAmKgMrWKcQotsDG1kLwi78rNSJWj21FU7mhxi8mWav9yMcZTcEbvhjev?cluster=devnet) |

## Verified on-chain evidence (summary)

- **Pyth devnet verified live** (Phase 1): SOL $71.316 / BTC $59,154.83 / ETH $1,657.06 at check time, matching CoinGecko within ~0.1%. Hermes requires an API key (401 since the 2026-08-26 Pyth Core cutover); the classic v1 oracle is dead on devnet — PythMarkets reads the **push** price accounts directly.
- **Full cycle proven twice** (2026-12-03): create → buy → resolve → claim, all transactions finalized on devnet and re-verified via RPC (`quickstart/verify-txs.cjs`). Creator fee +0.07 mUSDC verified on-chain.
- **Keeper proof** (`keeper/KEEPER-PROOF.md`, `keeper/markets.json`): keeper-created market auto-resolved from the live Pyth feed with no human action; final market state `winningSide = 1` (YES).
- **Two engineering fixes that matter**: websocket confirmation is unreliable through proxies, so all scripts confirm via HTTP `getSignatureStatuses` polling (`send-robust.cjs`); market duration must be > 300 s, so cycles use 360 s.

Full detail: `PHASE1.md` and `PHASE2-STEP1-3.md`.

## Disclosure — open-source components used

Per hackathon rules, PythMarkets is built on the following open-source components; all original code in this repo (app, keeper, quickstart scripts, docs) is the team's own work:

- **PREDICT pm-AMM program + `@pm-amm/sdk`** (MIT) — the on-chain prediction-market AMM and its TypeScript SDK. Program: https://github.com/sparkfun-labs/pm-amm
- **Pyth Network oracle** — price feeds (SOL/USD, BTC/USD, ETH/USD) on Solana devnet. https://pyth.network
- **Solana web3.js / Anchor / SPL Token** — standard Solana client libraries.

No other team's hackathon code is used. Devnet test assets only; nothing in this repo touches mainnet.

## Status

- [x] Phase 1 — research: Pyth devnet verified, pm-AMM verified, resolution authority mapped
- [x] Phase 2 — first live market + full 360 s cycle + keeper auto-resolution, all verified on-chain
- [x] App: market list, creation form, market page, transparency panel, burner wallet
- [x] Long Tail feature (`/long-tail`): CoinGecko screener + risk panel + Screener → Predict bridge + tokenized assets (Dec 2026)
- [ ] Demo video + hackathon submission (before 9 Dec 2026, 04:00 WIB)
- [ ] Long Tail submission (Superteam Earn, before 15 Dec 2026 23:59 UTC) + demo video ≤ 3 min

## License

MIT — see `LICENSE` if present; the pm-AMM SDK and program it builds on are MIT-licensed (see Disclosure above).
