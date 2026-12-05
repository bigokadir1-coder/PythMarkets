"use client";

import { useState } from "react";
import type { PmAmmClient } from "@pm-amm/sdk";
import { solscanAccountUrl, solscanTxUrl } from "@/lib/constants";
import type { MarketPrefill } from "@/lib/prefill";

/**
 * Market creation form (home page).
 *
 * Two market types:
 *  - PRICE: "SOL above $X at time T". Created by the KEEPER keypair via
 *    POST /api/create-market, so the keeper holds market.authority and can
 *    auto-resolve it from the Pyth feed at expiry.
 *  - BINARY: a free-form question. Created by the keeper too (via the same
 *    API route) OR by the user's burner wallet — burner-created markets are
 *    labelled MANUAL-RESOLVE, because only the creator key can resolve and
 *    the keeper does not hold the burner key.
 *
 * Duration is strictly > 300 s on-chain, so the picker offers 360 s / 1 h.
 */

type Creator = "keeper" | "burner";

interface Created {
  marketPda: string;
  marketId: number;
  name: string;
  tx: string;
  autoResolve: boolean;
}

export function CreateMarketForm({
  burnerClient,
  burnerReady,
  burnerPubkey,
  initial,
}: {
  burnerClient: PmAmmClient | null;
  burnerReady: boolean;
  burnerPubkey: string | null;
  /**
   * Prefill from /long-tail ("Long Tail Screener → Predict"). The home page
   * remounts this form (via `key`) when a prefill arrives, so these initial
   * values are applied. Strike comes from the live CoinGecko price.
   */
  initial?: MarketPrefill;
}) {
  const [type, setType] = useState<"price" | "binary">(initial?.type ?? "price");
  const [feed, setFeed] = useState(initial?.feed ?? "SOL/USD");
  const [strike, setStrike] = useState(initial?.strike ?? "75");
  const [direction, setDirection] = useState<"above" | "below">(initial?.direction ?? "above");
  const [name, setName] = useState(initial?.name ?? "");
  const [yesPct, setYesPct] = useState(initial?.yesPct ?? "50");
  const [duration, setDuration] = useState("360");
  const [deposit, setDeposit] = useState("10");
  const [creator, setCreator] = useState<Creator>("keeper");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const durationSecs = Number(duration);
      const depositUsdc = Number(deposit);
      if (creator === "keeper") {
        const body: Record<string, unknown> =
          type === "price"
            ? {
                type: "price",
                feed,
                strike: Number(strike),
                direction,
                durationSecs,
                depositUsdc,
              }
            : { type: "binary", name: name.trim(), durationSecs, depositUsdc };
        if (type === "binary") body.initialPriceBps = Math.round(Number(yesPct) * 100);
        const res = await fetch("/api/create-market", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `create failed (${res.status})`);
        setCreated({
          marketPda: data.marketPda,
          marketId: data.marketId,
          name: data.name,
          tx: data.tx,
          autoResolve: data.autoResolve,
        });
      } else {
        // Burner-created: the market is created client-side by the user's
        // burner wallet. Only that key can resolve it → manual-resolve.
        if (!burnerClient || !burnerPubkey) throw new Error("burner wallet not ready");
        const marketName =
          type === "price"
            ? `${feed} ${direction === "above" ? "above" : "below"} $${strike} (${durationSecs === 360 ? "6m" : "1h"})`
            : name.trim();
        if (!marketName) throw new Error("name is required for binary markets");
        const { marketId, marketPda, signature } = await burnerClient.send.createMarket({
          name: marketName,
          durationSecs,
          initialPriceBps: type === "binary" ? Math.round(Number(yesPct) * 100) : 5000,
          depositUsdc,
        });
        // Record it in the registry so the detail page can label it.
        await fetch("/api/registry", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            marketPda,
            marketId,
            name: marketName,
            type,
            feed: type === "price" ? feed : null,
            strike: type === "price" ? Number(strike) : null,
            direction: type === "price" ? direction : null,
            endTs: Math.floor(Date.now() / 1000) + durationSecs,
            createTx: signature,
            creator: burnerPubkey,
          }),
        });
        setCreated({ marketPda, marketId, name: marketName, tx: signature, autoResolve: false });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    padding: 8,
    background: "#14181f",
    color: "#fff",
    border: "1px solid #333",
    borderRadius: 6,
  } as const;

  return (
    <section
      style={{ border: "1px solid #2a2f3a", borderRadius: 8, padding: 16, marginBottom: 20 }}
    >
      <h2 style={{ fontSize: 17, margin: "0 0 4px" }}>Create a market</h2>
      {initial?.label && (
        <p style={{ color: "#93c5fd", fontSize: 13, margin: "0 0 8px" }}>
          Prefilled from the Long Tail screener: {initial.label} — check the strike, then create.
        </p>
      )}
      <p style={{ color: "#999", fontSize: 13, margin: "0 0 14px" }}>
        Price markets are created by the keeper and <strong>auto-resolve from Pyth</strong> at
        expiry. Markets created by your burner wallet are{" "}
        <strong>manual-resolve</strong> — only the creator key can resolve a market.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button
          onClick={() => setType("price")}
          style={{ background: type === "price" ? "#1d4ed8" : undefined }}
        >
          Price market
        </button>
        <button
          onClick={() => setType("binary")}
          style={{ background: type === "binary" ? "#1d4ed8" : undefined }}
        >
          Binary market
        </button>
      </div>

      {type === "price" ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <select value={feed} onChange={(e) => setFeed(e.target.value)} style={inputStyle} aria-label="Pyth feed">
            <option value="SOL/USD">SOL/USD</option>
            <option value="BTC/USD">BTC/USD</option>
            <option value="ETH/USD">ETH/USD</option>
          </select>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as "above" | "below")}
            style={inputStyle}
            aria-label="Direction"
          >
            <option value="above">above</option>
            <option value="below">below</option>
          </select>
          <span>$</span>
          <input
            value={strike}
            onChange={(e) => setStrike(e.target.value)}
            inputMode="decimal"
            style={{ ...inputStyle, width: 100 }}
            aria-label="Strike price in USD"
          />
          <span style={{ color: "#999", fontSize: 13 }}>at expiry</span>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Will it rain in Jakarta tomorrow?"
            maxLength={64}
            style={{ ...inputStyle, flex: 1, minWidth: 220 }}
            aria-label="Market question"
          />
          <label style={{ fontSize: 13, color: "#999" }}>
            YES{" "}
            <input
              value={yesPct}
              onChange={(e) => setYesPct(e.target.value)}
              inputMode="decimal"
              style={{ ...inputStyle, width: 64 }}
              aria-label="Initial YES percent"
            />
            %
          </label>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
        <label style={{ fontSize: 13, color: "#999" }}>
          Duration{" "}
          <select value={duration} onChange={(e) => setDuration(e.target.value)} style={inputStyle} aria-label="Duration">
            <option value="360">6 minutes (360 s)</option>
            <option value="3600">1 hour</option>
          </select>
        </label>
        <label style={{ fontSize: 13, color: "#999" }}>
          Deposit{" "}
          <input
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            inputMode="decimal"
            style={{ ...inputStyle, width: 80 }}
            aria-label="Deposit in mUSDC"
          />{" "}
          mUSDC
        </label>
      </div>

      <div style={{ display: "flex", gap: 16, marginTop: 12, fontSize: 13 }}>
        <label>
          <input
            type="radio"
            checked={creator === "keeper"}
            onChange={() => setCreator("keeper")}
          />{" "}
          Keeper creates it{type === "price" ? " — auto-resolve by Pyth" : " — manual resolve (no price rule)"}
        </label>
        <label>
          <input
            type="radio"
            checked={creator === "burner"}
            onChange={() => setCreator("burner")}
            disabled={!burnerReady}
          />{" "}
          My burner wallet creates it — manual-resolve
        </label>
      </div>

      <div style={{ marginTop: 14 }}>
        <button disabled={busy || (creator === "burner" && !burnerReady)} onClick={submit}>
          {busy ? "Creating…" : "Create market"}
        </button>
      </div>

      {error && <p style={{ color: "#f87171" }}>{error}</p>}
      {created && (
        <p style={{ color: "#4ade80" }}>
          Created <a href={`/market/${created.marketId}`}>{created.name}</a> ·{" "}
          <a href={solscanAccountUrl(created.marketPda)} target="_blank" rel="noreferrer">
            market account
          </a>{" "}
          ·{" "}
          <a href={solscanTxUrl(created.tx)} target="_blank" rel="noreferrer">
            create tx
          </a>{" "}
          · {created.autoResolve ? "auto-resolve by keeper" : "manual-resolve"}
        </p>
      )}
    </section>
  );
}
