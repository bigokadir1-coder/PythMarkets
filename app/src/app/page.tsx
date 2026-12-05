"use client";

import { useEffect, useMemo, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient, type MarketAccount } from "@pm-amm/sdk";
import { PROGRAM_ID, RPC_URL, USDC_MINT, solscanAccountUrl } from "@/lib/constants";
import { marketState } from "@/lib/pm-amm-helpers";
import { useBurnerWallet } from "@/hooks/useBurnerWallet";
import { BurnerBar } from "@/components/BurnerBar";
import { CreateMarketForm } from "@/components/CreateMarketForm";
import { loadPrefill, type MarketPrefill } from "@/lib/prefill";

function decodeName(name: number[]): string {
  return String.fromCharCode(...name).replace(/\0/g, "").trim();
}

interface Row {
  pda: string;
  marketId: number;
  name: string;
  endTs: number;
  yesPct: number;
  resolved: boolean;
  /** Registry info, when the market was created through this app / keeper. */
  feed?: string | null;
  strike?: number | null;
  direction?: string | null;
  autoResolve?: boolean;
}

export default function Home() {
  const burner = useBurnerWallet();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Prefill from /long-tail ("Long Tail Screener → Predict"): the screener
  // saves a MarketPrefill in sessionStorage and navigates here; it is read
  // once, then the form remounts with those initial values.
  const [prefill, setPrefill] = useState<MarketPrefill | null>(null);

  useEffect(() => {
    setPrefill(loadPrefill());
  }, []);

  const readOnly = useMemo(
    () => PmAmmClient.readOnly(new Connection(RPC_URL, "confirmed"), PROGRAM_ID, USDC_MINT),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [all, reg] = await Promise.all([
          readOnly.fetchAllMarkets(443),
          fetch("/api/registry")
            .then((r) => (r.ok ? r.json() : { markets: [] }))
            .catch(() => ({ markets: [] })),
        ]);
        const byId = new Map<number, { feed: string | null; strike: number | null; direction: string | null; autoResolve: boolean }>(
          (reg.markets as { marketId: number; feed: string | null; strike: number | null; direction: string | null; autoResolve: boolean }[]).map(
            (m) => [m.marketId, { feed: m.feed, strike: m.strike, direction: m.direction, autoResolve: m.autoResolve }],
          ),
        );
        const now = Math.floor(Date.now() / 1000);
        const list: Row[] = all
          .map(({ publicKey, account }: { publicKey: PublicKey; account: MarketAccount }) => ({
            pda: publicKey.toBase58(),
            marketId: Number(account.marketId),
            name: decodeName(account.name as unknown as number[]),
            endTs: account.endTs.toNumber(),
            yesPct: marketState(account).price * 100,
            resolved: account.resolved,
            ...(byId.get(Number(account.marketId)) ?? {}),
          }))
          .filter((r) => !r.resolved && r.endTs > now)
          .sort((a, b) => a.endTs - b.endTs);
        if (!cancelled) setRows(list);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [readOnly]);

  return (
    <div>
      <BurnerBar
        status={burner.status}
        error={burner.error}
        publicKey={burner.publicKey}
        balances={burner.balances}
        onReset={burner.reset}
      />
      <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Crypto price markets — auto-resolved by Pyth</h1>
      <p style={{ color: "#999", marginTop: 0 }}>
        Each market asks whether a crypto closes above (or below) a strike at expiry. When the
        clock runs out, the keeper reads the Pyth price feed and resolves the market — no human
        in the loop. Trade with your burner wallet (1,000 mUSDC, free on devnet).
      </p>
      <CreateMarketForm
        key={prefill ? `prefill-${prefill.label ?? prefill.type}` : "default"}
        burnerClient={burner.client}
        burnerReady={burner.status === "ready"}
        burnerPubkey={burner.publicKey?.toBase58() ?? null}
        initial={prefill ?? undefined}
      />
      {error && <p style={{ color: "#f87171" }}>Failed to list markets: {error}</p>}
      {rows === null && !error && <p>Loading markets…</p>}
      {rows !== null && rows.length === 0 && (
        <p>No active markets right now. The keeper creates new ones on a rolling schedule.</p>
      )}
      <div style={{ display: "grid", gap: 12 }}>
        {rows?.map((r) => (
          <a
            key={r.pda}
            href={`/market/${r.marketId}`}
            style={{
              display: "block",
              border: "1px solid #2a2f3a",
              borderRadius: 8,
              padding: 16,
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <strong>{r.name || `Market #${r.marketId}`}</strong>
              <span style={{ color: "#4ade80" }}>YES {r.yesPct.toFixed(1)}%</span>
            </div>
            <div style={{ color: "#888", fontSize: 13, marginTop: 6 }}>
              Ends {new Date(r.endTs * 1000).toLocaleString()} ·{" "}
              <span title={r.pda}>market #{r.marketId}</span> ·{" "}
              {r.feed && r.strike !== null && r.strike !== undefined ? (
                <span>
                  {r.feed} {r.direction === "above" ? ">" : "<"} ${r.strike} ·{" "}
                </span>
              ) : null}
              {r.autoResolve === true ? (
                <span style={{ color: "#4ade80" }}>auto-resolve by keeper</span>
              ) : r.autoResolve === false ? (
                <span style={{ color: "#fbbf24" }}>manual-resolve</span>
              ) : null}{" "}
              ·{" "}
              <a href={solscanAccountUrl(r.pda)} target="_blank" rel="noreferrer">
                Solscan
              </a>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
