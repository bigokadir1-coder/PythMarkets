/**
 * GET /api/coingecko?action=... — CoinGecko data for the Long Tail feature.
 *
 * Server-side proxy: keeps the (optional) API key off the client, adds a
 * 60 s in-memory cache (see src/lib/coingecko.ts) and CDN caching, so the
 * public API's low rate limit is never hit by page reloads.
 *
 * Actions:
 *  - markets   → Solana-ecosystem markets (250 rows, mcap desc)
 *  - trending  → /search/trending coins
 *  - pools     → trending Solana on-chain pools (liquidity, FDV, volume)
 *  - tokenized → tokenized-assets markets (category=tokenized-products)
 *  - coin&id=X → detail for one coin (risk panel)
 *  - token-pools&mint=X → GeckoTerminal pools holding one Solana mint
 */
import { NextResponse } from "next/server";
import {
  getCoin,
  getSolanaMarkets,
  getTokenPools,
  getTokenized,
  getTrending,
  getTrendingPools,
} from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=120";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "markets";
    let data: unknown;
    switch (action) {
      case "markets":
        data = { coins: await getSolanaMarkets() };
        break;
      case "trending":
        data = { coins: await getTrending() };
        break;
      case "pools":
        data = { pools: await getTrendingPools() };
        break;
      case "tokenized":
        data = { coins: await getTokenized() };
        break;
      case "coin": {
        const id = url.searchParams.get("id");
        if (!id) return NextResponse.json({ error: "missing ?id=" }, { status: 400 });
        data = await getCoin(id);
        break;
      }
      case "token-pools": {
        const mint = url.searchParams.get("mint");
        if (!mint) return NextResponse.json({ error: "missing ?mint=" }, { status: 400 });
        data = { pools: await getTokenPools(mint) };
        break;
      }
      default:
        return NextResponse.json({ error: `unknown action ${action}` }, { status: 400 });
    }
    return NextResponse.json(
      { ...((data as Record<string, unknown>) ?? {}), source: "CoinGecko", cachedAt: new Date().toISOString() },
      { headers: { "Cache-Control": CACHE_CONTROL } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
