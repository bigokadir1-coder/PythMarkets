"use client";

import { useEffect, useState } from "react";
import type { MarketCoin, TrendingItem, TrendingPool } from "@/lib/coingecko";
import { LongTailScreener } from "@/components/LongTailScreener";
import { TokenRiskPanel } from "@/components/TokenRiskPanel";
import { TokenizedAssets } from "@/components/TokenizedAssets";

/**
 * /long-tail — the Long Tail feature (CoinGecko hackathon, Dec 2026).
 *
 * A CoinGecko-powered screener for Solana's long tail, with a per-token
 * risk panel and a one-click bridge into the pm-AMM prediction markets.
 * CoinGecko data is core here: every price, market cap, FDV, volume and
 * pool on this page comes from the CoinGecko API (public endpoints, no key
 * — see src/lib/coingecko.ts). Solana integration: the bridge creates a
 * real market on the PREDICT pm-AMM (devnet, paper trading only).
 */
export default function LongTailPage() {
  const [markets, setMarkets] = useState<MarketCoin[] | null>(null);
  const [trending, setTrending] = useState<TrendingItem[]>([]);
  const [pools, setPools] = useState<TrendingPool[]>([]);
  const [tokenized, setTokenized] = useState<MarketCoin[]>([]);
  const [selected, setSelected] = useState<MarketCoin | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Deep link: /long-tail?coin=bonk opens that token's risk panel directly.
  useEffect(() => {
    if (!markets) return;
    const id = new URLSearchParams(window.location.search).get("coin");
    if (!id) return;
    const found = markets.find((m) => m.id === id);
    if (found) setSelected(found);
  }, [markets]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [m, t, p, tk] = await Promise.all([
          fetch("/api/coingecko?action=markets").then((r) => {
            if (!r.ok) throw new Error(`markets HTTP ${r.status}`);
            return r.json();
          }),
          fetch("/api/coingecko?action=trending").then((r) => (r.ok ? r.json() : { coins: [] })),
          fetch("/api/coingecko?action=pools").then((r) => (r.ok ? r.json() : { pools: [] })),
          fetch("/api/coingecko?action=tokenized").then((r) => (r.ok ? r.json() : { coins: [] })),
        ]);
        if (cancelled) return;
        setMarkets(m.coins ?? []);
        setTrending(t.coins ?? []);
        setPools(p.pools ?? []);
        setTokenized(tk.coins ?? []);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Long Tail Screener → Predict</h1>
      <p style={{ color: "#999", marginTop: 0 }}>
        Solana&rsquo;s long tail — small-cap tokens beyond the majors — screened with live{" "}
        <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a> data.
        Pick a token, check its risks (liquidity, dilution, volatility), cross-check the price
        against Pyth, then turn it into a prediction market on the pm-AMM in one click. Devnet
        only — paper trading, no real funds.
      </p>

      {error && (
        <p style={{ color: "#f87171" }}>
          Failed to load CoinGecko data: {error}. The public API rate-limits aggressively — wait
          a minute and reload.
        </p>
      )}
      {markets === null && !error && <p>Loading CoinGecko data…</p>}

      {markets !== null && (
        <LongTailScreener
          markets={markets}
          trending={trending}
          pools={pools}
          selectedId={selected?.id ?? null}
          onSelect={setSelected}
        />
      )}

      {selected && <TokenRiskPanel key={selected.id} coin={selected} />}

      {tokenized.length > 0 && <TokenizedAssets coins={tokenized} />}

      <p style={{ color: "#666", fontSize: 12 }}>
        Market data by <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a>{" "}
        (including <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">GeckoTerminal</a>{" "}
        on-chain pool data). Prices are indicative and refresh every 60 s — always check the live
        price before creating a market. Nothing here is investment advice.
      </p>
    </div>
  );
}
