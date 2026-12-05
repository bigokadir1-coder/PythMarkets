"use client";

import { useEffect, useState } from "react";
import type { CoinDetail, MarketCoin, TokenPool } from "@/lib/coingecko";
import { fmtCompact, fmtPct, fmtUsd, pctColor } from "@/lib/format";
import { savePrefill } from "@/lib/prefill";

/**
 * Per-token risk panel for a screener selection.
 *
 * Reads CoinGecko detail + on-chain pools, scores three long-tail risks
 * (thin liquidity, FDV/market-cap dilution, 7-day volatility), cross-checks
 * the CoinGecko price against the live Pyth feed when one exists, and
 * bridges into market creation:
 *  - token WITH a Pyth feed (SOL/BTC/ETH) → prefilled PRICE market,
 *    auto-resolved by the keeper from Pyth at expiry.
 *  - token WITHOUT a Pyth feed → prefilled BINARY market (manual-resolve),
 *    clearly labelled as such — no oracle can settle it automatically.
 */

// CoinGecko id -> Pyth feed in this app (see src/lib/constants.ts).
const PYTH_FEED_BY_COIN_ID: Record<string, string> = {
  solana: "SOL/USD",
  bitcoin: "BTC/USD",
  ethereum: "ETH/USD",
};

interface PythQuote {
  price: number;
  fresh: boolean;
  ageSeconds: number;
  confBps: number;
}

type Risk = "high" | "medium" | "low";

function flag(label: string, level: Risk, detail: string) {
  const color = level === "high" ? "#f87171" : level === "medium" ? "#fbbf24" : "#4ade80";
  return (
    <li key={label} style={{ color }}>
      <strong>{label}</strong> <span style={{ color: "#ccc" }}>{detail}</span>
    </li>
  );
}

export function TokenRiskPanel({ coin }: { coin: MarketCoin }) {
  const [detail, setDetail] = useState<CoinDetail | null>(null);
  const [pools, setPools] = useState<TokenPool[] | null>(null);
  const [pyth, setPyth] = useState<PythQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const feed = PYTH_FEED_BY_COIN_ID[coin.id] ?? null;
  const price = coin.current_price;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    setPools(null);
    setPyth(null);
    (async () => {
      try {
        const d = (await fetch(`/api/coingecko?action=coin&id=${encodeURIComponent(coin.id)}`).then((r) => {
          if (!r.ok) throw new Error(`coin detail HTTP ${r.status}`);
          return r.json();
        })) as CoinDetail;
        if (cancelled) return;
        setDetail(d);
        const mint = d.platforms?.solana;
        if (mint) {
          const p = (await fetch(
            `/api/coingecko?action=token-pools&mint=${encodeURIComponent(mint)}`,
          ).then((r) => (r.ok ? r.json() : { pools: [] }))) as { pools: TokenPool[] };
          if (!cancelled) setPools(p.pools ?? []);
        } else {
          setPools([]);
        }
        if (feed) {
          const q = (await fetch(`/api/pyth?feed=${encodeURIComponent(feed)}`).then((r) => {
            if (!r.ok) throw new Error(`pyth HTTP ${r.status}`);
            return r.json();
          })) as PythQuote;
          if (!cancelled) setPyth(q);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [coin.id, feed]);

  const md = detail?.market_data;
  const mcap = md?.market_cap.usd ?? coin.market_cap;
  const fdv = md?.fully_diluted_valuation.usd ?? coin.fully_diluted_valuation;
  const ratio = mcap && fdv ? fdv / mcap : null;
  const change7d = md?.price_change_percentage_7d ?? coin.price_change_percentage_7d_in_currency;
  const high24 = md?.high_24h.usd ?? coin.high_24h;
  const low24 = md?.low_24h.usd ?? coin.low_24h;
  const rangePct =
    price && high24 && low24 && price > 0 ? ((high24 - low24) / price) * 100 : null;
  const bestPool = pools && pools.length > 0 ? pools[0] : null;
  const bestReserve = bestPool?.reserve_in_usd ? Number(bestPool.reserve_in_usd) : null;
  const mint = detail?.platforms?.solana ?? null;

  const flags: React.ReactNode[] = [];
  let highCount = 0;
  if (ratio !== null) {
    const level: Risk = ratio > 5 ? "high" : ratio > 2 ? "medium" : "low";
    if (level === "high") highCount += 1;
    flags.push(
      flag(
        "FDV / market cap",
        level,
        `${ratio.toFixed(2)}× — ${level === "high" ? "most supply is not circulating yet; heavy future dilution" : level === "medium" ? "material supply still to unlock" : "most supply already circulating"}`,
      ),
    );
  }
  if (change7d !== null && change7d !== undefined) {
    const a = Math.abs(change7d);
    const level: Risk = a > 50 ? "high" : a > 25 ? "medium" : "low";
    if (level === "high") highCount += 1;
    flags.push(
      flag(
        "7-day volatility",
        level,
        `${fmtPct(change7d)} over 7 days${level === "high" ? " — swings this big can gap through a strike" : ""}`,
      ),
    );
  }
  if (bestReserve !== null) {
    const level: Risk = bestReserve < 100_000 ? "high" : bestReserve < 1_000_000 ? "medium" : "low";
    if (level === "high") highCount += 1;
    flags.push(
      flag(
        "On-chain liquidity",
        level,
        `best pool holds ${fmtCompact(bestReserve)}${level === "high" ? " — thin; a single trade moves the price" : level === "medium" ? " — modest depth" : " — reasonable depth for a long-tail token"}`,
      ),
    );
  } else if (pools !== null) {
    flags.push(
      flag("On-chain liquidity", "medium", "no Solana pool found via GeckoTerminal — liquidity unverified"),
    );
  }
  if (rangePct !== null) {
    const level: Risk = rangePct > 30 ? "high" : rangePct > 20 ? "medium" : "low";
    if (level === "high") highCount += 1;
    flags.push(flag("24h range", level, `${rangePct.toFixed(1)}% between the 24h high and low`));
  }

  const verdict = highCount >= 2 ? "High risk" : highCount === 1 ? "Elevated risk" : "Lower risk (for a long-tail token)";
  const verdictColor = highCount >= 2 ? "#f87171" : highCount === 1 ? "#fbbf24" : "#4ade80";

  const pythDiffBps =
    pyth && price ? Math.abs((pyth.price - price) / price) * 10_000 : null;

  function bridgePrice(direction: "above" | "below") {
    if (!feed || !price) return;
    const strike = String(Number(price.toPrecision(4)));
    savePrefill({
      source: "long-tail",
      type: "price",
      feed,
      strike,
      direction,
      label: `${coin.symbol.toUpperCase()} · ${fmtUsd(price)} · CoinGecko`,
    });
    window.location.href = "/";
  }

  function bridgeBinary() {
    savePrefill({
      source: "long-tail",
      type: "binary",
      name: `${coin.symbol.toUpperCase()} above ${fmtUsd(price)} in 1h?`,
      yesPct: "50",
      label: `${coin.symbol.toUpperCase()} · ${fmtUsd(price)} · CoinGecko`,
    });
    window.location.href = "/";
  }

  return (
    <section style={{ border: "1px solid #2a2f3a", borderRadius: 8, padding: 16, marginBottom: 20 }}>
      <h2 style={{ fontSize: 17, margin: "0 0 4px" }}>
        {coin.name} ({coin.symbol.toUpperCase()}) — risk panel
      </h2>
      <p style={{ color: "#999", fontSize: 13, margin: "0 0 14px" }}>
        Price <strong style={{ color: "#fff" }}>{fmtUsd(price)}</strong> · market cap{" "}
        {fmtCompact(mcap)} · FDV {fmtCompact(fdv)} · vol 24h {fmtCompact(coin.total_volume)} ·{" "}
        <span style={{ color: pctColor(coin.price_change_percentage_24h) }}>
          {fmtPct(coin.price_change_percentage_24h)} 24h
        </span>{" "}
        · <span style={{ color: pctColor(change7d) }}>{fmtPct(change7d)} 7d</span> · data by{" "}
        <a href={`https://www.coingecko.com/en/coins/${coin.id}`} target="_blank" rel="noreferrer">
          CoinGecko
        </a>
        {mint && (
          <>
            {" "}· mint{" "}
            <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noreferrer">
              {mint.slice(0, 6)}…{mint.slice(-4)}
            </a>
          </>
        )}
      </p>

      {loading && <p>Loading detail…</p>}
      {error && <p style={{ color: "#f87171" }}>Risk panel failed to load: {error}</p>}

      {!loading && !error && (
        <>
          <p style={{ margin: "0 0 8px" }}>
            Verdict: <strong style={{ color: verdictColor }}>{verdict}</strong>
          </p>
          <ul style={{ margin: "0 0 14px", paddingLeft: 20, fontSize: 13 }}>{flags}</ul>

          {bestPool && (
            <p style={{ color: "#999", fontSize: 13, margin: "0 0 14px" }}>
              Biggest pool: <strong style={{ color: "#ccc" }}>{bestPool.name}</strong> · liquidity{" "}
              {fmtCompact(bestReserve)} · vol 24h {fmtCompact(bestPool.volume_usd_h24 ? Number(bestPool.volume_usd_h24) : null)} ·{" "}
              <a
                href={`https://www.geckoterminal.com/solana/pools/${bestPool.address}`}
                target="_blank"
                rel="noreferrer"
              >
                GeckoTerminal
              </a>
            </p>
          )}

          {feed ? (
            <div style={{ fontSize: 13, marginBottom: 14 }}>
              <strong>CoinGecko vs Pyth cross-check ({feed}):</strong>{" "}
              {pyth ? (
                <>
                  CoinGecko {fmtUsd(price)} vs Pyth {fmtUsd(pyth.price)} —{" "}
                  <span style={{ color: pythDiffBps !== null && pythDiffBps > 100 ? "#fbbf24" : "#4ade80" }}>
                    {pythDiffBps !== null ? `${pythDiffBps.toFixed(0)} bps apart` : "—"}
                  </span>{" "}
                  · Pyth feed {pyth.fresh ? "fresh" : `stale (${pyth.ageSeconds}s old)`}
                  {pythDiffBps !== null && pythDiffBps > 100 && " — prices disagree; double-check the strike before creating"}
                </>
              ) : (
                "loading Pyth price…"
              )}
            </div>
          ) : (
            <p style={{ color: "#999", fontSize: 13, margin: "0 0 14px" }}>
              No Pyth price feed exists for this token, so an auto-resolved price market is not
              possible — a binary market below is manual-resolve (only its creator can settle it).
            </p>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {feed && price ? (
              <>
                <button onClick={() => bridgePrice("above")}>
                  Predict: {coin.symbol.toUpperCase()} above {fmtUsd(price)}
                </button>
                <button onClick={() => bridgePrice("below")}>
                  Predict: {coin.symbol.toUpperCase()} below {fmtUsd(price)}
                </button>
                <span style={{ color: "#888", fontSize: 12, alignSelf: "center" }}>
                  → price market, auto-resolved by Pyth (keeper creates it)
                </span>
              </>
            ) : (
              <>
                <button onClick={bridgeBinary}>
                  Predict: {coin.symbol.toUpperCase()} above {fmtUsd(price)} in 1h?
                </button>
                <span style={{ color: "#888", fontSize: 12, alignSelf: "center" }}>
                  → binary market, manual-resolve (no Pyth feed for this token)
                </span>
              </>
            )}
          </div>
          <p style={{ color: "#666", fontSize: 12, margin: "10px 0 0" }}>
            Paper trading on Solana devnet only — test funds, no real value. The strike is
            prefilled from the CoinGecko price above; edit it on the home page before creating.
          </p>
        </>
      )}
    </section>
  );
}
