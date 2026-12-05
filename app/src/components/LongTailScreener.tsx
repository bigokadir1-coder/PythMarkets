"use client";

import { useMemo, useState } from "react";
import type {
  MarketCoin,
  TrendingItem,
  TrendingPool,
} from "@/lib/coingecko";
import { fmtCompact, fmtPct, fmtUsd, pctColor } from "@/lib/format";

/**
 * Long-tail screener: Solana-ecosystem tokens from CoinGecko, four views.
 *
 * "Long tail" = market cap $100K–$100M, stablecoins excluded — the tokens
 * too small for the majors' radar, where a prediction market is actually
 * interesting. Gainers/losers rank the same universe by 24 h move.
 * Trending shows what traders are searching right now; Pools shows the
 * hottest on-chain Solana pools (liquidity, FDV, 24 h volume).
 */

const STABLE_SYMBOLS = new Set([
  "USDT", "USDC", "DAI", "FDUSD", "USDE", "USD1", "PYUSD", "TUSD",
  "FRAX", "USDD", "LUSD", "GUSD", "USDG", "RLUSD", "EURI", "EURC",
]);

const LONG_TAIL_MIN_MCAP = 100_000;
const LONG_TAIL_MAX_MCAP = 100_000_000;

function isStable(c: MarketCoin): boolean {
  return STABLE_SYMBOLS.has(c.symbol.toUpperCase());
}

type Tab = "long-tail" | "trending" | "gainers" | "losers" | "pools";

const tableStyle = { width: "100%", borderCollapse: "collapse", fontSize: 13 } as const;
const thStyle = { textAlign: "left", color: "#888", padding: "6px 8px", borderBottom: "1px solid #2a2f3a" } as const;
const tdStyle = { padding: "6px 8px", borderBottom: "1px solid #1c212b" } as const;
const numStyle = { textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #1c212b" } as const;

export function LongTailScreener({
  markets,
  trending,
  pools,
  selectedId,
  onSelect,
}: {
  markets: MarketCoin[];
  trending: TrendingItem[];
  pools: TrendingPool[];
  selectedId: string | null;
  onSelect: (coin: MarketCoin) => void;
}) {
  const [tab, setTab] = useState<Tab>("long-tail");
  const [limit, setLimit] = useState(25);

  const byId = useMemo(() => new Map(markets.map((m) => [m.id, m])), [markets]);

  const longTail = useMemo(
    () =>
      markets.filter(
        (m) =>
          !isStable(m) &&
          m.market_cap !== null &&
          m.market_cap >= LONG_TAIL_MIN_MCAP &&
          m.market_cap <= LONG_TAIL_MAX_MCAP,
      ),
    [markets],
  );

  const gainers = useMemo(
    () =>
      markets
        .filter((m) => !isStable(m) && m.price_change_percentage_24h !== null)
        .sort((a, b) => (b.price_change_percentage_24h ?? 0) - (a.price_change_percentage_24h ?? 0)),
    [markets],
  );
  const losers = useMemo(() => [...gainers].reverse(), [gainers]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "long-tail", label: `Long tail (${longTail.length})` },
    { id: "trending", label: "Trending" },
    { id: "gainers", label: "Top gainers 24h" },
    { id: "losers", label: "Top losers 24h" },
    { id: "pools", label: `Pools (${pools.length})` },
  ];

  function coinRows(list: MarketCoin[]) {
    return list.slice(0, limit).map((c) => (
      <tr
        key={c.id}
        onClick={() => onSelect(c)}
        style={{
          cursor: "pointer",
          background: selectedId === c.id ? "#16202e" : undefined,
        }}
      >
        <td style={tdStyle}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.image} alt="" width={20} height={20} style={{ borderRadius: "50%" }} />
            <span>
              <strong>{c.name}</strong>{" "}
              <span style={{ color: "#888" }}>{c.symbol.toUpperCase()}</span>
            </span>
          </span>
        </td>
        <td style={numStyle}>{fmtUsd(c.current_price)}</td>
        <td style={{ ...numStyle, color: pctColor(c.price_change_percentage_24h) }}>
          {fmtPct(c.price_change_percentage_24h)}
        </td>
        <td style={{ ...numStyle, color: pctColor(c.price_change_percentage_7d_in_currency) }}>
          {fmtPct(c.price_change_percentage_7d_in_currency)}
        </td>
        <td style={numStyle}>{fmtCompact(c.market_cap)}</td>
        <td style={numStyle}>{fmtCompact(c.fully_diluted_valuation)}</td>
        <td style={numStyle}>{fmtCompact(c.total_volume)}</td>
      </tr>
    ));
  }

  return (
    <section style={{ border: "1px solid #2a2f3a", borderRadius: 8, padding: 16, marginBottom: 20 }}>
      <h2 style={{ fontSize: 17, margin: "0 0 4px" }}>Long-tail screener — Solana ecosystem</h2>
      <p style={{ color: "#999", fontSize: 13, margin: "0 0 14px" }}>
        Click a token to open its risk panel and turn it into a prediction market.{" "}
        <span style={{ color: "#888" }}>
          Long tail = market cap $100K–$100M, stablecoins excluded. Data by{" "}
          <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a>.
        </span>
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); setLimit(25); }}
            style={{ background: tab === t.id ? "#1d4ed8" : undefined }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "trending" ? (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>#</th>
              <th style={thStyle}>Token</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Price</th>
              <th style={{ ...thStyle, textAlign: "right" }}>24h</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Market cap</th>
            </tr>
          </thead>
          <tbody>
            {trending.slice(0, limit).map((t, i) => {
              const m = byId.get(t.id);
              const price = m?.current_price ?? t.data?.price ?? null;
              return (
                <tr
                  key={t.id}
                  onClick={() => m && onSelect(m)}
                  style={{ cursor: m ? "pointer" : "default", background: selectedId === t.id ? "#16202e" : undefined }}
                >
                  <td style={tdStyle}>{i + 1}</td>
                  <td style={tdStyle}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.thumb} alt="" width={20} height={20} style={{ borderRadius: "50%" }} />
                      <span>
                        <strong>{t.name}</strong>{" "}
                        <span style={{ color: "#888" }}>{t.symbol.toUpperCase()}</span>
                      </span>
                      {!m && <span style={{ color: "#888", fontSize: 12 }}>(not in Solana list)</span>}
                    </span>
                  </td>
                  <td style={numStyle}>{fmtUsd(price)}</td>
                  <td style={{ ...numStyle, color: pctColor(m?.price_change_percentage_24h) }}>
                    {fmtPct(m?.price_change_percentage_24h)}
                  </td>
                  <td style={numStyle}>{fmtCompact(m?.market_cap ?? null)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : tab === "pools" ? (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Pool</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Price</th>
              <th style={{ ...thStyle, textAlign: "right" }}>FDV</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Liquidity</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Vol 24h</th>
              <th style={{ ...thStyle, textAlign: "right" }}>24h</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Txns 24h</th>
            </tr>
          </thead>
          <tbody>
            {pools.slice(0, limit).map((p) => (
              <tr key={p.id}>
                <td style={tdStyle}>
                  <strong>{p.name}</strong>
                  <div style={{ color: "#888", fontSize: 12 }}>
                    <a
                      href={`https://solscan.io/account/${p.address}?cluster=mainnet`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {p.address.slice(0, 8)}…{p.address.slice(-4)}
                    </a>
                  </div>
                </td>
                <td style={numStyle}>{fmtUsd(p.base_token_price_usd ? Number(p.base_token_price_usd) : null)}</td>
                <td style={numStyle}>{fmtCompact(p.fdv_usd ? Number(p.fdv_usd) : null)}</td>
                <td style={numStyle}>{fmtCompact(p.reserve_in_usd ? Number(p.reserve_in_usd) : null)}</td>
                <td style={numStyle}>{fmtCompact(p.volume_usd_h24 ? Number(p.volume_usd_h24) : null)}</td>
                <td style={{ ...numStyle, color: pctColor(p.price_change_h24 ? Number(p.price_change_h24) : null) }}>
                  {fmtPct(p.price_change_h24 ? Number(p.price_change_h24) : null)}
                </td>
                <td style={numStyle}>
                  {p.txns_h24_buys !== null && p.txns_h24_sells !== null
                    ? (p.txns_h24_buys + p.txns_h24_sells).toLocaleString("en-US")
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Token</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Price</th>
              <th style={{ ...thStyle, textAlign: "right" }}>24h</th>
              <th style={{ ...thStyle, textAlign: "right" }}>7d</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Market cap</th>
              <th style={{ ...thStyle, textAlign: "right" }}>FDV</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Vol 24h</th>
            </tr>
          </thead>
          <tbody>
            {coinRows(tab === "long-tail" ? longTail : tab === "gainers" ? gainers : losers)}
          </tbody>
        </table>
      )}

      {(tab !== "pools" ? (tab === "long-tail" ? longTail.length : tab === "trending" ? trending.length : gainers.length) : pools.length) > limit && (
        <button onClick={() => setLimit((l) => l + 25)} style={{ marginTop: 12 }}>
          Show 25 more
        </button>
      )}
      <p style={{ color: "#666", fontSize: 12, margin: "12px 0 0" }}>
        Data by <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a> ·{" "}
        <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">GeckoTerminal</a> (on-chain pools).
        Prices refresh every 60 s. This is market data, not investment advice.
      </p>
    </section>
  );
}
