/**
 * Robust send helper — HTTP-only, NO websocket.
 *
 * The egress proxy breaks wss (EPROTO "wrong version number"), so the SDK's
 * provider.sendAndConfirm always times out even when the tx lands. This sends
 * via sendRawTransaction and polls getSignatureStatuses until finalized.
 *
 * TypeScript port of ../quickstart/send-robust.cjs (proven by every tx in
 * PHASE2-STEP1-3.md). Server-side only.
 */
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddress,
} from "@solana/spl-token";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendTx(
  conn: Connection,
  kp: Keypair,
  ixs: TransactionInstruction[],
  label: string,
): Promise<string> {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = kp.publicKey;
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.sign(kp);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const t0 = Date.now();
  while (Date.now() - t0 < 120_000) {
    await sleep(5000);
    const st = await conn.getSignatureStatuses([sig]);
    const s = st.value[0];
    if (s && s.confirmationStatus === "finalized") {
      if (s.err) {
        const txInfo = await conn.getTransaction(sig, {
          commitment: "confirmed",
          maxSupportedTransactionVersion: 0,
        });
        const logs = (txInfo?.meta?.logMessages ?? []).join("\n  ");
        throw new Error(`[${label}] tx failed on-chain: ${JSON.stringify(s.err)}\n  ${logs}`);
      }
      return sig;
    }
    if (s && s.err) throw new Error(`[${label}] tx error: ${JSON.stringify(s.err)}`);
  }
  const st = await conn.getSignatureStatuses([sig]);
  const s = st.value[0];
  if (s && !s.err && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) {
    return sig;
  }
  throw new Error(`[${label}] not confirmed after 120s — sig ${sig} (check explorer; may have landed)`);
}

export function computeBudgetIx(units: number): TransactionInstruction {
  return ComputeBudgetProgram.setComputeUnitLimit({ units });
}

/** Returns { ata, ix } — ix is null when the ATA already exists. */
export async function ensureAtaIx(
  conn: Connection,
  payer: Keypair,
  mint: PublicKey,
  owner: PublicKey,
): Promise<{ ata: PublicKey; ix: TransactionInstruction | null }> {
  const ata = await getAssociatedTokenAddress(mint, owner, true);
  const info = await conn.getAccountInfo(ata);
  if (info) return { ata, ix: null };
  return {
    ata,
    ix: createAssociatedTokenAccountInstruction(payer.publicKey, ata, owner, mint),
  };
}
