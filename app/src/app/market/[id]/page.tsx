"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient, type MarketAccount } from "@pm-amm/sdk";
import { PROGRAM_ID, RPC_URL, USDC_MINT, solscanAccountUrl, solscanTxUrl } from "@/lib/constants";
import { marketState, minOutput, quoteSwap } from "@/lib/pm-amm-helpers";
import { useBurnerWallet } from "@/hooks/useBurnerWallet";
import { BurnerBar } from "@/components/BurnerBar";
import { TransparencyPanel } from "@/components/TransparencyPanel";

function decodeName(name: number[]): string {
  return String.fromCharCode(...name).replace(/\0/g, "").trim();
}

export default function MarketPage({ params }: { params: { id: string } }) {
  const marketId = Number(params.id);
  const burner = useBurnerWallet();
  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [pda, setPda] = useState<PublicKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState(false);
  const [lastSig, setLastSig] = useState<string | null>(null);

  const readOnly = useMemo(
    () => PmAmmClient.readOnly(new Connection(RPC_URL, "confirmed"), PROGRAM_ID, USDC_MINT),
    [],
  );

  const refresh = useCallback(async () => {
    try {
      const p = readOnly.marketPda(marketId);
      setPda(p);
      setMarket(await readOnly.fetchMarket(p));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [readOnly, marketId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const state = market ? marketState(market) : null;

  async function trade(side: "yes" | "no") {
    if (!burner.client || !pda || !market) return;
    setBusy(true);
    setError(null);
    setLastSig(null);
    try {
      const m = await burner.client.fetchMarket(pda);
      if (!m) throw new Error("market not found");
      const amountInMicro = Math.round(parseFloat(amount) * 1_000_000);
      const direction = side === "yes" ? "usdcToYes" : "usdcToNo";
      // quoteSwap is fee-aware; apply 1% slippage on top.
      const q = quoteSwap(m, direction, amountInMicro);
      const minOut = minOutput(q, 100);
      const sig = await burner.client.send.swap(pda, direction, amountInMicro, minOut);
      setLastSig(sig);
      await burner.refresh();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function claim() {
    if (!burner.client || !pda) return;
    setBusy(true);
    setError(null);
    try {
      const sig = await burner.client.send.claimWinnings(pda);
      setLastSig(sig);
      await burner.refresh();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <BurnerBar
        status={burner.status}
        error={burner.error}
        publicKey={burner.publicKey}
        balances={burner.balances}
        onReset={burner.reset}
      />
      <a href="/">← All markets</a>
      {error && <p style={{ color: "#f87171" }}>{error}</p>}
      {!market && !error && <p>Loading market #{marketId}…</p>}
      {market && (
        <div>
          <h1 style={{ fontSize: 22 }}>{decodeName(market.name as unknown as number[])}</h1>
          <p style={{ color: "#999" }}>
            Market #{marketId} · ends {new Date(market.endTs.toNumber() * 1000).toLocaleString()} ·{" "}
            <a href={solscanAccountUrl(pda!.toBase58())} target="_blank" rel="noreferrer">
              Solscan
            </a>
          </p>
          <p style={{ fontSize: 28 }}>
            YES <strong>{((state?.price ?? 0) * 100).toFixed(1)}%</strong> · NO{" "}
            <strong>{(100 - (state?.price ?? 0) * 100).toFixed(1)}%</strong>
          </p>
          <p style={{ color: "#999", fontSize: 13 }}>
            {market.resolved
              ? `Resolved: ${market.winningSide === 1 ? "YES" : "NO"} won. Winners claim 1 mUSDC per winning token.`
              : "Live. At expiry the keeper reads the Pyth price feed and resolves this market automatically — no human decides the outcome."}
          </p>
          {!market.resolved && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 16 }}>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                style={{ width: 90, padding: 8, background: "#14181f", color: "#fff", border: "1px solid #333", borderRadius: 6 }}
                aria-label="mUSDC amount"
              />
              <span>mUSDC</span>
              <button disabled={busy || burner.status !== "ready"} onClick={() => trade("yes")}>
                Buy YES
              </button>
              <button disabled={busy || burner.status !== "ready"} onClick={() => trade("no")}>
                Buy NO
              </button>
            </div>
          )}
          {market.resolved && (
            <button disabled={busy || burner.status !== "ready"} onClick={claim}>
              Claim winnings
            </button>
          )}
          {busy && <p>Waiting for confirmation…</p>}
          {lastSig && (
            <p>
              Transaction:{" "}
              <a href={solscanTxUrl(lastSig)} target="_blank" rel="noreferrer">
                {lastSig.slice(0, 20)}…
              </a>
            </p>
          )}
          {burner.status !== "ready" && (
            <p style={{ color: "#fbbf24" }}>Fund your burner wallet first (automatic, devnet only).</p>
          )}
          <TransparencyPanel marketId={marketId} />
        </div>
      )}
    </div>
  );
}
