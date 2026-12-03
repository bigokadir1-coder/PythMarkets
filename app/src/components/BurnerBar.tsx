"use client";

import type { Balances } from "../hooks/burner";
import type { BurnerStatus } from "../hooks/useBurnerWallet";

/** One-line burner wallet status: address + balances + reset. Devnet only. */
export function BurnerBar({
  status,
  error,
  publicKey,
  balances,
  onReset,
}: {
  status: BurnerStatus;
  error: string | null;
  publicKey: { toBase58(): string } | null;
  balances: Balances | null;
  onReset: () => void;
}) {
  return (
    <div
      style={{
        border: "1px solid #2a2f3a",
        borderRadius: 8,
        padding: "10px 14px",
        marginBottom: 20,
        display: "flex",
        gap: 16,
        alignItems: "center",
        flexWrap: "wrap",
        fontSize: 13,
      }}
    >
      <strong>Burner wallet</strong>
      <span style={{ color: status === "ready" ? "#4ade80" : "#fbbf24" }}>{status}</span>
      {publicKey && <code>{publicKey.toBase58().slice(0, 8)}…</code>}
      {balances && (
        <span>
          {balances.sol.toFixed(3)} SOL · {balances.usdc.toFixed(0)} mUSDC
        </span>
      )}
      {error && <span style={{ color: "#f87171" }}>{error}</span>}
      <button onClick={onReset} style={{ marginLeft: "auto" }}>
        New wallet
      </button>
    </div>
  );
}
