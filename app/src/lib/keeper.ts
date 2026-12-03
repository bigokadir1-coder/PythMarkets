import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import bs58 from "bs58";
import { PYTH_FEEDS } from "./constants";
import { readPythPrice } from "./pyth";

/**
 * Keeper (Phase 2) — automatic resolution via Pyth.
 *
 * PHASE 1 STATUS: skeleton only. Nothing here runs on a schedule yet and no
 * keypair is loaded. The keeper is a server-side process that holds the
 * BUILDER wallet — the same keypair that created the markets, i.e. the
 * `market.authority` that is the ONLY key allowed to call resolve_market.
 *
 * How it works:
 *  1. Every 15 s, list markets whose authority == keeper pubkey, endTs has
 *     passed, and resolved == false.
 *  2. For each, look up its rule in the market registry (created at market
 *     creation time): { feed: "SOL/USD", strike: 150, direction: "above" }.
 *     Rule semantics: YES wins iff price(feed) > strike at/after endTs
 *     (direction "above"); NO wins otherwise. A tie (|price-strike| tiny)
 *     resolves NO by convention — documented on the market page.
 *  3. Read the Pyth push-feed account on devnet (no Hermes, no API key).
 *     Refuse the price if stale (>120 s), partly verified, or conf > 0.5%.
 *  4. Call client.send.resolveMarket(market, side) — ONE transaction per
 *     market. Log market, price, side, signature. Never resolve twice
 *     (re-check `resolved` right before sending).
 *  5. If the price is unusable, SKIP the market and retry next tick — never
 *     guess, never resolve on a stale price.
 *
 * Why the keeper can resolve: pm-AMM resolution is authority-only
 * (market.authority == creator key). There is no oracle hook in the program,
 * so the keeper is an off-chain signer. The trust assumption is explicit:
 * the keeper key is the market creator; anyone can verify on-chain that the
 * resolved side matches the Pyth price at endTs (the market page shows the
 * feed, strike, price and signature).
 *
 * Feed re-discovery fallback: the keeper reads the fixed sponsored push
 * account in PYTH_FEEDS. If that account goes stale (> maxAgeSeconds) the
 * keeper re-runs the memcmp scan (receiver program, offset 41 = feed-id
 * bytes) and switches to the freshest verified PriceUpdateV2 account for
 * that feed. Never scan-and-pick blindly per tick — that is ~65k accounts
 * for SOL/USD and burns RPC quota.
 */

export interface MarketRule {
  marketPda: string;
  marketId: number;
  name: string;
  feed: keyof typeof PYTH_FEEDS; // "SOL/USD" | "BTC/USD" | "ETH/USD"
  strike: number; // USD strike, e.g. 150 means "SOL > $150"
  direction: "above" | "below";
  endTs: number; // unix seconds, == market endTs
}

export interface ResolveDecision {
  marketPda: string;
  marketId: number;
  feed: string;
  price: number;
  strike: number;
  side: "yes" | "no";
  signature?: string;
  skipped?: string;
}

export function loadKeeperKeypair(): Keypair {
  const secret = process.env.KEEPER_SECRET_KEY;
  if (!secret) throw new Error("KEEPER_SECRET_KEY is not set (server env only)");
  return Keypair.fromSecretKey(bs58.decode(secret));
}

export function makeKeeperClient(connection: Connection, keypair: Keypair): PmAmmClient {
  const provider = new AnchorProvider(connection, new Wallet(keypair), {
    commitment: "confirmed",
  });
  const programId = new PublicKey(
    process.env.NEXT_PUBLIC_PROGRAM_ID ??
      "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
  );
  const usdcMint = new PublicKey(
    process.env.NEXT_PUBLIC_USDC_MINT ??
      "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
  );
  return PmAmmClient.fromProvider(provider, programId, usdcMint);
}

/** Decide + resolve every due market in the registry. Returns one entry per market. */
export async function resolveDueMarkets(
  client: PmAmmClient,
  rules: MarketRule[],
): Promise<ResolveDecision[]> {
  const now = Math.floor(Date.now() / 1000);
  const out: ResolveDecision[] = [];
  for (const rule of rules) {
    const base = {
      marketPda: rule.marketPda,
      marketId: rule.marketId,
      feed: rule.feed,
      price: NaN,
      strike: rule.strike,
      side: "no" as const,
    };
    if (now < rule.endTs) continue; // not due yet
    const market = new PublicKey(rule.marketPda);
    const m = await client.fetchMarket(market);
    if (!m) {
      out.push({ ...base, skipped: "market account not found" });
      continue;
    }
    if (m.resolved) continue; // already resolved — never double-resolve
    if (!m.authority.equals(client.walletPubkey())) {
      out.push({ ...base, skipped: "keeper is not this market's authority" });
      continue;
    }
    let price: number;
    try {
      const feed = PYTH_FEEDS[rule.feed];
      const p = await readPythPrice(client.connection, feed.account, {
        feedId: feed.id,
        maxAgeSeconds: 120,
        maxConfidenceBps: 50,
      });
      price = p.price;
    } catch (e) {
      out.push({ ...base, skipped: `unusable Pyth price: ${(e as Error).message}` });
      continue;
    }
    const yesWins =
      rule.direction === "above" ? price > rule.strike : price < rule.strike;
    const side = yesWins ? "yes" : "no";
    const signature = await client.send.resolveMarket(market, side);
    out.push({ ...base, price, side, signature });
  }
  return out;
}
