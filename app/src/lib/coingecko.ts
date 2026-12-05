/**
 * Server-side CoinGecko client for the Long Tail feature.
 *
 * Uses the PUBLIC CoinGecko API — no key required. If the free Analyst API
 * key (Pro tier) is set as COINGECKO_API_KEY, requests go to the Pro host
 * (https://pro-api.coingecko.com/api/v3) with header `x-cg-pro-api-key`
 * (higher rate limits). NEVER commit a key.
 *
 * Rate-limit hygiene: the public API allows only a handful of calls per
 * minute from one IP, and Vercel egress IPs are shared — every response is
 * cached in memory for 60 s, and the API route adds `s-maxage=60` so the
 * CDN caches too.
 *
 * Sources:
 *  - /coins/markets (category=solana-ecosystem) — the screener universe
 *  - /search/trending — what traders are looking at right now
 *  - /onchain/networks/solana/trending_pools — on-chain pools + liquidity
 *  - /coins/markets (category=tokenized-products) — tokenized assets
 *  - /coins/{id} — per-token detail for the risk panel
 *  - GeckoTerminal /networks/solana/tokens/{mint}/pools — pools for one mint
 */

const PUBLIC_BASE = "https://api.coingecko.com/api/v3";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const GECKO_TERMINAL_BASE = "https://api.geckoterminal.com/api/v2";
const API_KEY = process.env.COINGECKO_API_KEY; // optional, never committed
// Analyst keys are Pro-tier: they authenticate against the Pro host with
// `x-cg-pro-api-key`. Without a key the public API is used (no header).
// COINGECKO_API_BASE_URL overrides the host (must match the key type).
const BASE =
  process.env.COINGECKO_API_BASE_URL ?? (API_KEY ? PRO_BASE : PUBLIC_BASE);

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; data: unknown }>();

async function cgFetch<T>(path: string, base: string = BASE): Promise<T> {
  const key = `${base}${path}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.data as T;
  const headers: Record<string, string> = {};
  if (base === BASE && API_KEY) headers["x-cg-pro-api-key"] = API_KEY;
  const res = await fetch(`${base}${path}`, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `CoinGecko ${path} -> HTTP ${res.status} ${text.slice(0, 200)}`,
    );
  }
  const data = (await res.json()) as T;
  cache.set(key, { at: now, data });
  return data;
}

export interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number | null;
  high_24h: number | null;
  low_24h: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d_in_currency: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
  max_supply: number | null;
  last_updated: string;
}

export async function getSolanaMarkets(): Promise<MarketCoin[]> {
  return cgFetch<MarketCoin[]>(
    "/coins/markets?vs_currency=usd&category=solana-ecosystem" +
      "&order=market_cap_desc&per_page=250&page=1" +
      "&price_change_percentage=24h,7d",
  );
}

export interface TrendingItem {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number | null;
  thumb: string;
  price_btc: number;
  data?: { price?: number; price_change_percentage_24h?: Record<string, number> };
}

export async function getTrending(): Promise<TrendingItem[]> {
  const data = await cgFetch<{ coins: { item: TrendingItem }[] }>(
    "/search/trending",
  );
  return data.coins.map((c) => c.item);
}

export interface TrendingPool {
  id: string;
  name: string;
  address: string;
  base_token_price_usd: string | null;
  fdv_usd: string | null;
  market_cap_usd: string | null;
  reserve_in_usd: string | null;
  volume_usd_h24: string | null;
  price_change_h24: string | null;
  txns_h24_buys: number | null;
  txns_h24_sells: number | null;
  pool_created_at: string | null;
}

interface RawPool {
  id: string;
  attributes: {
    name: string;
    address: string;
    base_token_price_usd?: string | null;
    fdv_usd?: string | null;
    market_cap_usd?: string | null;
    reserve_in_usd?: string | null;
    volume_usd?: { h24?: string | null };
    price_change_percentage?: { h24?: string | null };
    transactions?: { h24?: { buys?: number; sells?: number } };
    pool_created_at?: string | null;
  };
}

export async function getTrendingPools(): Promise<TrendingPool[]> {
  const data = await cgFetch<{ data: RawPool[] }>(
    "/onchain/networks/solana/trending_pools",
  );
  return data.data.map((p) => ({
    id: p.id,
    name: p.attributes.name,
    address: p.attributes.address,
    base_token_price_usd: p.attributes.base_token_price_usd ?? null,
    fdv_usd: p.attributes.fdv_usd ?? null,
    market_cap_usd: p.attributes.market_cap_usd ?? null,
    reserve_in_usd: p.attributes.reserve_in_usd ?? null,
    volume_usd_h24: p.attributes.volume_usd?.h24 ?? null,
    price_change_h24: p.attributes.price_change_percentage?.h24 ?? null,
    txns_h24_buys: p.attributes.transactions?.h24?.buys ?? null,
    txns_h24_sells: p.attributes.transactions?.h24?.sells ?? null,
    pool_created_at: p.attributes.pool_created_at ?? null,
  }));
}

export async function getTokenized(): Promise<MarketCoin[]> {
  return cgFetch<MarketCoin[]>(
    "/coins/markets?vs_currency=usd&category=tokenized-products" +
      "&order=market_cap_desc&per_page=25&page=1" +
      "&price_change_percentage=24h,7d",
  );
}

export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  image: { large: string };
  platforms: Record<string, string | null>;
  market_data: {
    current_price: { usd: number | null };
    market_cap: { usd: number | null };
    fully_diluted_valuation: { usd: number | null };
    total_volume: { usd: number | null };
    high_24h: { usd: number | null };
    low_24h: { usd: number | null };
    price_change_percentage_24h: number | null;
    price_change_percentage_7d: number | null;
    circulating_supply: number | null;
    total_supply: number | null;
    max_supply: number | null;
  };
  last_updated: string;
}

export async function getCoin(id: string): Promise<CoinDetail> {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error(`invalid coin id ${id}`);
  return cgFetch<CoinDetail>(
    `/coins/${encodeURIComponent(id)}?localization=false&tickers=false` +
      "&market_data=true&community_data=false&developer_data=false&sparkline=false",
  );
}

export interface TokenPool {
  name: string;
  address: string;
  reserve_in_usd: string | null;
  volume_usd_h24: string | null;
  price_change_h24: string | null;
  fdv_usd: string | null;
}

export async function getTokenPools(mint: string): Promise<TokenPool[]> {
  if (!/^[A-Za-z0-9]{32,44}$/.test(mint)) throw new Error(`invalid mint ${mint}`);
  const data = await cgFetch<{ data: RawPool[] }>(
    `/networks/solana/tokens/${mint}/pools`,
    GECKO_TERMINAL_BASE,
  );
  return data.data.map((p) => ({
    name: p.attributes.name,
    address: p.attributes.address,
    reserve_in_usd: p.attributes.reserve_in_usd ?? null,
    volume_usd_h24: p.attributes.volume_usd?.h24 ?? null,
    price_change_h24: p.attributes.price_change_percentage?.h24 ?? null,
    fdv_usd: p.attributes.fdv_usd ?? null,
  }));
}
