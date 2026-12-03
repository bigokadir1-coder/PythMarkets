/**
 * GET /api/pyth?feed=SOL/USD — live Pyth push-feed price from devnet.
 *
 * Reads the fixed sponsored PriceUpdateV2 account for the feed (see
 * src/lib/constants.ts PYTH_FEEDS) straight from the devnet RPC — no Hermes,
 * no API key. Never errors just because the price is stale: the response
 * always carries the raw price + age + a `fresh` flag (age ≤ 120 s,
 * verification level 1, confidence ≤ 50 bps), so the UI can show a stale
 * warning instead of a blank panel.
 */
import { NextResponse } from "next/server";
import { Connection } from "@solana/web3.js";
import { PYTH_FEEDS } from "@/lib/constants";
import { decodePriceUpdateV2 } from "@/lib/pyth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const feedKey = url.searchParams.get("feed") ?? "SOL/USD";
    const feed = PYTH_FEEDS[feedKey];
    if (!feed) {
      return NextResponse.json(
        { error: `unknown feed ${feedKey} (use SOL/USD, BTC/USD or ETH/USD)` },
        { status: 400 },
      );
    }
    const rpc = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
    const conn = new Connection(rpc, "confirmed");
    const info = await conn.getAccountInfo(feed.account, "confirmed");
    if (!info) {
      return NextResponse.json({ error: `no price feed account at ${feed.account.toBase58()}` }, { status: 502 });
    }
    const p = decodePriceUpdateV2(Buffer.from(info.data), feed.id);
    const confBps = p.price > 0 ? (p.conf * 10_000) / p.price : Infinity;
    const fresh = p.verificationLevel === 1 && p.ageSeconds <= 120 && confBps <= 50;
    return NextResponse.json({
      feed: feed.symbol,
      feedId: feed.id,
      account: feed.account.toBase58(),
      price: p.price,
      conf: p.conf,
      confBps: Math.round(confBps * 100) / 100,
      exponent: p.exponent,
      publishTime: p.publishTime,
      ageSeconds: p.ageSeconds,
      verificationLevel: p.verificationLevel,
      fresh,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
