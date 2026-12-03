// Shared robust send helper — HTTP-only, NO websocket.
// The egress proxy breaks wss (EPROTO "wrong version number"), so the SDK's
// provider.sendAndConfirm always times out even when the tx lands. This sends
// via sendRawTransaction and polls getSignatureStatuses until finalized.
const { Transaction, ComputeBudgetProgram } = require('@solana/web3.js');
const { getAssociatedTokenAddress, createAssociatedTokenAccountInstruction } = require('@solana/spl-token');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendTx(conn, kp, ixs, label) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = kp.publicKey;
  const { blockhash } = await conn.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.sign(kp);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  console.log(`sent [${label}] ${sig} https://solscan.io/tx/${sig}?cluster=devnet`);
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    await sleep(5000);
    const st = await conn.getSignatureStatuses([sig]);
    const s = st.value[0];
    if (s && s.confirmationStatus === 'finalized') {
      if (s.err) {
        const txInfo = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
        console.log('FAILED logs:\n  ' + (txInfo?.meta?.logMessages || []).join('\n  '));
        throw new Error(`[${label}] tx failed on-chain: ${JSON.stringify(s.err)}`);
      }
      console.log(`finalized [${label}] slot ${s.slot}`);
      return sig;
    }
    if (s && s.err) throw new Error(`[${label}] tx error: ${JSON.stringify(s.err)}`);
  }
  const st = await conn.getSignatureStatuses([sig]);
  const s = st.value[0];
  if (s && !s.err && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) {
    console.log(`confirmed (late) [${label}]`);
    return sig;
  }
  throw new Error(`[${label}] not confirmed after 120s — sig ${sig} (check explorer; may have landed)`);
}

function computeBudgetIx(units) {
  return ComputeBudgetProgram.setComputeUnitLimit({ units });
}

// Returns { ata, ix } — ix is null when the ATA already exists.
async function ensureAtaIx(conn, kp, mint, owner) {
  const ata = await getAssociatedTokenAddress(mint, owner, true);
  const info = await conn.getAccountInfo(ata);
  if (info) return { ata, ix: null };
  return { ata, ix: createAssociatedTokenAccountInstruction(kp.publicKey, ata, owner, mint) };
}

module.exports = { sendTx, computeBudgetIx, ensureAtaIx, sleep };
