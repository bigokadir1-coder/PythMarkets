/**
 * Prefill for the market-creation form, passed from /long-tail to / via
 * sessionStorage (same tab only, cleared after one read). Lets a screener
 * row become a real pm-AMM market in one click.
 */
export interface MarketPrefill {
  source: "long-tail";
  type: "price" | "binary";
  /** Pyth feed, for price markets (SOL/USD, BTC/USD, ETH/USD only). */
  feed?: string;
  /** Strike in USD, for price markets. */
  strike?: string;
  direction?: "above" | "below";
  /** Question, for binary markets. */
  name?: string;
  yesPct?: string;
  /** Human label shown in the form, e.g. "BONK · $0.000012 · CoinGecko". */
  label?: string;
}

const KEY = "pythmarkets-prefill";

export function savePrefill(p: MarketPrefill): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable — the link still lands on the home page */
  }
}

export function loadPrefill(): MarketPrefill | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as MarketPrefill;
    if (parsed?.source !== "long-tail") return null;
    return parsed;
  } catch {
    return null;
  }
}
