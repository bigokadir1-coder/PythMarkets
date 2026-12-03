"use client";

import { useEffect, useState } from "react";
import { PYTH_FEEDS, solscanAccountUrl, solscanTxUrl } from "@/lib/constants";

/**
 * Resolution transparency panel (market detail page).
 *
 * Shows everything needed to audit the outcome on-chain:
 *  - who can resolve (creator = market authority) and whether the keeper
 *    auto-resolves it from Pyth or it is manual-resolve
 *  - the Pyth feed account, strike, direction and the exact rule
 *    (YES wins iff price > strike for "above"; a tie resolves NO)
 *  - the LIVE Pyth price (polled every 30 s) and, once resolved, the price
 *    the keeper read at resolution time + the resolve tx
 *  - the creator fee: 2% on the USDC leg of every swap, split 50% protocol
 *    DAO / 50% market creator, paid automatically per trade
 *
 * Data: registry entry via GET /api/registry?marketId=… merged with the
 * live price via GET /api/pyth?feed=…. Markets created outside this app are
 * not in the registry — the panel says so plainly.
 */

interface RegistryEntry {
  marketPda: string;
  marketId: number;
  name: string;
  type: "price" | "binary";
  feed: string | null;
  strike: number | null;
  direction: "above" | "below" | null;
  endTs: number;
  createTx: string;
  creator: string;
  autoResolve: boolean;
  resolveTx?: string | null;
  resolvedSide?: "yes" | "no" | null;
  resolvePrice?: number | null;
  resolvePriceTs?: number | null;
  creatorFeeEarned?: number | null;
  onchain: { resolved: boolean; winningSide: number; authority: string; endTs: number } | null;
}

interface PythNow {
  price: number;
  ageSeconds: number;
  fresh: boolean;
  confBps: number;
}

export function TransparencyPanel({ marketId }: { marketId: number }) {
  const [entry, setEntry] = useState<RegistryEntry | null | undefined>(undefined);
  const [pyth, setPyth] = useState<PythNow | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/registry?marketId=${marketId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setEntry(d?.markets?.[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setEntry(null);
      });
    return () => {
      cancelled = true;
    };
  }, [marketId]);

  const feed = entry?.feed ?? null;
  useEffect(() => {
    if (!feed) return;
    let cancelled = false;
    const load = () => {
      fetch(`/api/pyth?feed=${encodeURIComponent(feed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d) setPyth({ price: d.price, ageSeconds: d.ageSeconds, fresh: d.fresh, confBps: d.confBps });
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [feed]);

  if (entry === undefined) return <p>Loading resolution details…</p>;

  const resolved = entry?.onchain?.resolved ?? false;
  const winningSide =
    entry?.resolvedSide ?? (entry?.onchain?.winningSide === 1 ? "yes" : entry?.onchain?.winningSide === 2 ? "no" : null);
  const creatorAddr = entry?.creator || entry?.onchain?.authority || "";

  const row = (label: string, value: React.ReactNode) => (
    <div style={{ display: "flex", gap: 12, padding: "6px 0", borderBottom: "1px solid #1e2430", fontSize: 14 }}>
      <span style={{ color: "#999", width: 170, flexShrink: 0 }}>{label}</span>
      <span>{value}</span>
    </div>
  );

  return (
    <section style={{ border: "1px solid #2a2f3a", borderRadius: 8, padding: 16, marginTop: 24 }}>
      <h2 style={{ fontSize: 17, margin: "0 0 8px" }}>Resolution transparency</h2>

      {entry === null && (
        <p style={{ color: "#999", fontSize: 14 }}>
          This market is not in the keeper registry — it was created outside this app, so the
          keeper cannot auto-resolve it. Only its creator (market authority) can resolve it.
        </p>
      )}

      {entry !== null && (
        <div>
          {row(
            "Resolver",
            entry.autoResolve ? (
              <span style={{ color: "#4ade80" }}>
                Keeper — auto-resolves from Pyth at expiry
              </span>
            ) : (
              <span style={{ color: "#fbbf24" }}>
                Manual-resolve — only the creator can resolve this market
              </span>
            ),
          )}
          {row(
            "Creator (authority)",
            creatorAddr ? (
              <a href={solscanAccountUrl(creatorAddr)} target="_blank" rel="noreferrer">
                {creatorAddr.slice(0, 12)}…
              </a>
            ) : (
              "unknown"
            ),
          )}
          {entry.type === "price" && entry.feed && (
            <>
              {row(
                "Pyth feed",
                <span>
                  {entry.feed} ·{" "}
                  <a
                    href={solscanAccountUrl(PYTH_FEEDS[entry.feed]?.account.toBase58() ?? "")}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {PYTH_FEEDS[entry.feed]?.account.toBase58().slice(0, 12)}…
                  </a>
                </span>,
              )}
              {row("Strike", `$${entry.strike}`)}
              {row("Direction", entry.direction)}
              {row(
                "Rule",
                `YES wins iff ${entry.feed} ${entry.direction === "above" ? ">" : "<"} $${entry.strike} at expiry. A tie resolves NO.`,
              )}
              {row(
                "Live Pyth price",
                pyth ? (
                  <span>
                    ${pyth.price.toLocaleString(undefined, { maximumFractionDigits: 4 })} ·{" "}
                    <span style={{ color: pyth.fresh ? "#4ade80" : "#fbbf24" }}>
                      {pyth.ageSeconds}s old{pyth.fresh ? "" : " — stale, keeper will wait"}
                    </span>{" "}
                    · ±{pyth.confBps} bps
                  </span>
                ) : (
                  "loading…"
                ),
              )}
            </>
          )}
          {entry.type === "binary" && row("Rule", "Free-form question — no oracle rule; the creator decides the outcome.")}
          {row(
            "Created",
            <span>
              {entry.createTx ? (
                <a href={solscanTxUrl(entry.createTx)} target="_blank" rel="noreferrer">
                  create tx
                </a>
              ) : (
                "create tx not recorded"
              )}{" "}
              ·{" "}
              <a href={solscanAccountUrl(entry.marketPda)} target="_blank" rel="noreferrer">
                market account
              </a>
            </span>,
          )}
          {resolved && (
            <>
              {row("Outcome", winningSide ? `${winningSide.toUpperCase()} won` : "resolved")}
              {entry.resolvePrice !== undefined && entry.resolvePrice !== null && (
                <>{row("Pyth price at resolution", `$${entry.resolvePrice.toLocaleString()}`)}</>
              )}
              {entry.resolveTx && (
                <>{row("Resolve tx", <a href={solscanTxUrl(entry.resolveTx)} target="_blank" rel="noreferrer">{entry.resolveTx.slice(0, 20)}…</a>)}</>
              )}
            </>
          )}
          {row(
            "Creator fee",
            entry.creatorFeeEarned !== undefined && entry.creatorFeeEarned !== null
              ? `${entry.creatorFeeEarned} mUSDC earned so far`
              : "2% on the USDC leg of every swap, split 50% protocol DAO / 50% creator — paid automatically per trade, no claim step.",
          )}
        </div>
      )}
    </section>
  );
}
