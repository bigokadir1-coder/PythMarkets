import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pyth Auto Predict — pm-AMM prediction markets, resolved by Pyth",
  description:
    "Crypto price prediction markets on PREDICT pm-AMM (Solana devnet) that resolve automatically via the Pyth oracle. Burner wallet: trade in one tap.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#0b0e14", color: "#e6e9ef" }}>
        <header style={{ padding: "16px 24px", borderBottom: "1px solid #222", display: "flex", gap: 16, alignItems: "baseline" }}>
          <a href="/" style={{ color: "#fff", textDecoration: "none", fontWeight: 700, fontSize: 20 }}>
            Pyth Auto Predict
          </a>
          <a href="/long-tail" style={{ color: "#93c5fd", textDecoration: "none", fontSize: 14 }}>
            Long Tail Screener
          </a>
          <span style={{ color: "#888", fontSize: 13 }}>
            pm-AMM · Solana devnet · auto-resolved by Pyth
          </span>
        </header>
        <main style={{ maxWidth: 960, margin: "0 auto", padding: 24 }}>{children}</main>
        <footer style={{ padding: "16px 24px", color: "#666", fontSize: 12, borderTop: "1px solid #222" }}>
          Devnet only — test funds, no real value. Markets resolve automatically from the Pyth
          price feed at expiry; the keeper key is the market creator (pm-AMM authority-only
          resolution).
        </footer>
      </body>
    </html>
  );
}
