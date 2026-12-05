"use client";

import type { MarketCoin } from "@/lib/coingecko";
import { fmtCompact, fmtPct, fmtUsd, pctColor } from "@/lib/format";

/**
 * Tokenized assets: real-world assets on-chain (T-bills, gold, stocks…),
 * from CoinGecko's `tokenized-products` category. Read-only showcase — the
 * point for Long Tail is that tokenized assets are the other end of the
 * "long tail": everything beyond the majors now has a tradeable token.
 */
export function TokenizedAssets({ coins }: { coins: MarketCoin[] }) {
  if (!coins || coins.length === 0) return null;
  return (
    <section style={{ border: "1px solid #2a2f3a", borderRadius: 8, padding: 16, marginBottom: 20 }}>
      <h2 style={{ fontSize: 17, margin: "0 0 4px" }}>Tokenized assets</h2>
      <p style={{ color: "#999", fontSize: 13, margin: "0 0 14px" }}>
        Real-world assets as tokens (treasuries, gold, stocks, funds) — the long tail beyond
        crypto-native coins. Data by{" "}
        <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a>{" "}
        (category: tokenized-products).
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr>
            <th style={{ textAlign: "left", color: "#888", padding: "6px 8px", borderBottom: "1px solid #2a2f3a" }}>Asset</th>
            <th style={{ textAlign: "right", color: "#888", padding: "6px 8px", borderBottom: "1px solid #2a2f3a" }}>Price</th>
            <th style={{ textAlign: "right", color: "#888", padding: "6px 8px", borderBottom: "1px solid #2a2f3a" }}>24h</th>
            <th style={{ textAlign: "right", color: "#888", padding: "6px 8px", borderBottom: "1px solid #2a2f3a" }}>Market cap</th>
            <th style={{ textAlign: "right", color: "#888", padding: "6px 8px", borderBottom: "1px solid #2a2f3a" }}>Vol 24h</th>
          </tr>
        </thead>
        <tbody>
          {coins.slice(0, 10).map((c) => (
            <tr key={c.id}>
              <td style={{ padding: "6px 8px", borderBottom: "1px solid #1c212b" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.image} alt="" width={20} height={20} style={{ borderRadius: "50%" }} />
                  <a
                    href={`https://www.coingecko.com/en/coins/${c.id}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "inherit", textDecoration: "none" }}
                  >
                    <strong>{c.name}</strong>{" "}
                    <span style={{ color: "#888" }}>{c.symbol.toUpperCase()}</span>
                  </a>
                </span>
              </td>
              <td style={{ textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #1c212b" }}>{fmtUsd(c.current_price)}</td>
              <td style={{ textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #1c212b", color: pctColor(c.price_change_percentage_24h) }}>
                {fmtPct(c.price_change_percentage_24h)}
              </td>
              <td style={{ textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #1c212b" }}>{fmtCompact(c.market_cap)}</td>
              <td style={{ textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #1c212b" }}>{fmtCompact(c.total_volume)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
