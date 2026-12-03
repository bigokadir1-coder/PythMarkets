# PythMarkets Keeper — auto-resolution service (Solana devnet)

The keeper is the feature that makes PythMarkets different from a plain
pm-AMM front-end: price markets resolve **themselves**, from the live Pyth
oracle feed, with no human in the loop. It is an off-chain signer that
holds the builder keypair — the same key that **created** the markets, so
it is `market.authority`, the only key the pm-AMM program allows to call
`resolveMarket`.

> **Devnet only.** No mainnet, no real funds. Never point the keeper at
> mainnet, and never reuse the keeper keypair on mainnet.

## How it works

1. **Poll every 15 s** (devnet RPC is rate-limited — never poll faster).
   The registry (`markets.json`) is reloaded fresh each tick, so markets
   created while the keeper runs are picked up automatically.
2. For each registry market with `status: "live"` whose `endTs` has
   passed: re-fetch the market on-chain and re-check `resolved`
   (`winningSide == 0`) **and** `authority == keeper pubkey` immediately
   before sending. Markets created by anyone else are out of reach by
   design — the keeper can only resolve markets it created.
3. Read the **fixed sponsored Pyth push account** for the market's feed
   (SOL/USD `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`,
   BTC/USD `3YS63W2VRk5WhNfjmDd2j1bzPCVcBTXWJs5AFvcN1G4N`,
   ETH/USD `42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC`).
   Never scan for the feed per tick — SOL/USD alone has ~65k
   PriceUpdateV2 accounts, mostly ancient.
4. **Price-read rules (all must pass, or SKIP and retry next tick):**
   verification level 1 (Full), age ≤ 120 s, confidence ≤ 50 bps
   (0.5% of price), exponent in [-18, 0] (the garbage-exponent guard —
   see PHASE1.md §3). **Never resolve on a stale/unusable price.**
5. **Decision:** direction `"above"` → YES wins iff `price > strike`;
   `"below"` → YES wins iff `price < strike`. A **tie resolves NO** by
   convention (documented on the market page).
6. **Resolve:** one transaction per market, via the robust HTTP-only
   sender (`send-robust.cjs` — websocket confirmation is broken through
   the egress proxy, so `sendAndConfirm` times out even when the tx
   lands). After finalization the keeper re-fetches the market to confirm
   the resolved side, logs market + Pyth price (value, `publish_time`,
   age) + side + signature, and persists the resolution into
   `markets.json`. **Never double-resolve:** the on-chain `resolved`
   check runs on every tick before any send.

## Files

| File | What it is |
|---|---|
| `keeper.cjs` | The daemon. Poll loop + resolve logic. `--once` for a single pass. |
| `create-market.cjs` | Creates a keeper-owned price market (strike from the live Pyth feed, or `--strike auto` = spot rounded to nearest $0.50 / $50 BTC), optional buy, registers it in `markets.json`. |
| `claim.cjs` | Claims winnings for a resolved market; records mUSDC recovered. |
| `read-pyth.cjs` | One-off live Pyth read: `node read-pyth.cjs SOL/USD`. |
| `pyth.cjs` | PriceUpdateV2 decode + validated read (exponent guard, verif/age/conf checks). |
| `send-robust.cjs` | `sendRawTransaction` + poll `getSignatureStatuses` until finalized. |
| `markets.json` | Registry of keeper markets (see below). |
| `keeper.log` | Append-only human log (one line per event). |
| `KEEPER-PROOF.md` | Live devnet proof: PDAs, signatures, prices, links. |

## Run

```bash
cd keeper
npm install            # once (81 packages; @pm-amm/sdk + web3.js + Anchor)
# daemon (leave running — it watches markets.json and resolves at endTs):
NODE_USE_ENV_PROXY=1 nohup node keeper.cjs > keeper-daemon.log 2>&1 &
# single pass (cron / health check):
NODE_USE_ENV_PROXY=1 node keeper.cjs --once
```

`NODE_USE_ENV_PROXY=1` is required — Node's `fetch` ignores the egress
proxy env vars otherwise (same lesson as the TaskMarket CLI and the
quickstart faucet claim).

Environment (all optional):

| Variable | Default | Meaning |
|---|---|---|
| `KEEPER_KEYPAIR_PATH` | `../quickstart/devnet-wallet.json` | Keeper/builder keypair (chmod 600). The private key is **never printed or logged**. |
| `KEEPER_REGISTRY` | `./markets.json` | Registry path. |
| `KEEPER_POLL_SECS` | `15` | Poll interval in seconds (never below 15 on public devnet RPC). |

## Create a price market

```bash
# Strike from the live feed (auto = spot rounded to nearest $0.50):
NODE_USE_ENV_PROXY=1 node create-market.cjs --feed SOL/USD --strike auto \
  --direction above --duration 360 --deposit 10 --buy 2 --side yes \
  --name "SOL above \$71 in 6 min?"
# Explicit strike, longer demo market, no trade:
NODE_USE_ENV_PROXY=1 node create-market.cjs --feed BTC/USD --strike 59300 \
  --direction above --duration 3600 --deposit 50 --buy 0
```

Duration must be **strictly > 300 s** (on-chain `end_ts > now + 300`;
exactly 300 s fails with `InvalidDuration`). The market is created by
the keeper keypair, so the keeper holds authority and can auto-resolve it.

## Claim winnings

```bash
NODE_USE_ENV_PROXY=1 node claim.cjs --market <MARKET_PDA>
```

`claimWinnings` burns **all** YES+NO held and pays 1 mUSDC per winning
token (the handler ignores its `_amount` argument — verified in the
pm-AMM source, PHASE2 §2). The script prints mUSDC before/after so the
recovered amount is exact, and marks the registry entry `claimed`.

## Registry format (`markets.json`)

```json
{
  "version": 1,
  "updated": "2026-12-03T03:41:10.394Z",
  "markets": [
    {
      "marketPda": "AemVvpcsNzA3zsW6y66ytDnrj319sVVghs59K7i3SqG6",
      "marketId": 139139785637614,
      "name": "SOL above $71 in 6 min?",
      "feed": "SOL/USD",
      "feedId": "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
      "feedAccount": "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
      "strike": 71,
      "direction": "above",
      "endTs": 1796269615,
      "depositUsdc": 10,
      "buyUsdc": 2,
      "buySide": "yes",
      "bought": "3.700606",
      "createdTx": "4D5Wws5m...",
      "buyTx": "5WG96MPN...",
      "pythAtCreation": { "price": 71.05429522, "publishTime": 1796269246, "ageSeconds": 9, "conf": 0.0203199 },
      "status": "live | resolved | claimed",
      "createdAt": "2026-12-03T03:41:10.394Z",
      "link": "https://pm-amm-devnet.vercel.app/market/139139785637614",
      "resolution": {
        "price": 71.10815894, "publishTime": 1796269600, "ageSeconds": 17,
        "conf": 0.02462128, "exponent": -8, "verificationLevel": 1,
        "feedAccount": "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
        "side": "yes", "winningSide": 1,
        "tx": "gThBB34UuPYQaHCDFaVqimjj2xi2tyx3qdQNrtfApgqBbDYbBJY8TWj2syQeZU3o3FgvPx3ESCoghnF6zYyM12H",
        "resolvedAt": "2026-12-03T03:47:04.023Z",
        "solscan": "https://solscan.io/tx/gThBB34UuPYQaHCDFaVqimjj2xi2tyx3qdQNrtfApgqBbDYbBJY8TWj2syQeZU3o3FgvPx3ESCoghnF6zYyM12H?cluster=devnet"
      },
      "claim": {
        "tx": "3MbbjtTuNo94eMHauAZTax9SECccCdAhH1umNdSq797SxRaDUWLYWRipZNr46jFdZpV34v9KgsUPBYiqxW1C8XwE", "mUsdcBefore": "924.297146",
        "mUsdcAfter": "927.997752", "mUsdcRecovered": "3.700606",
        "claimedAt": "2026-12-03T03:48:36.697Z"
      }
    }
  ]
}
```

## Safety rules

- **Devnet only.** Never mainnet, never real funds.
- **Never print the private key** — not in logs, chat, files, or error
  output. The keypair file is chmod 600.
- **Never resolve on a stale/unusable price.** Skip and retry next tick.
- **Never double-resolve.** Re-check `resolved` + authority on-chain
  immediately before sending, every tick.
- **One tx per market.** No batching of resolves.
- **Never scan Pyth per tick.** Read only the fixed sponsored account
  per feed; re-discovery (memcmp scan on the receiver program) is a
  manual fallback if an account goes stale, never an automatic per-tick
  step.
- **Do not re-claim the pm-AMM faucet for SOL** (drip is off server-side)
  and do not retry the BlastAPI/Alchemy probes.
- **Do not touch Aldi's own wallets** — the keeper uses only the builder
  wallet at `quickstart/devnet-wallet.json`.

## Trust model (be honest about it)

Resolution is authority-only in pm-AMM: whoever holds the keeper key
decides outcomes. The mitigation is transparency, not cryptography —
every resolution is fully auditable on-chain: the market page shows the
feed, the strike, the Pyth price at endTs, and the resolve signature, so
anyone can check the resolved side matches the oracle price. A
manual-resolve fallback (same keypair, `claim.cjs`-style script) exists
if the keeper is down at endTs.
