// Verify two devnet tx signatures via RPC (HTTP-only, proxy-aware).
const { Connection } = require('@solana/web3.js');
const sigs = process.argv.slice(2);
(async () => {
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
  for (const sig of sigs) {
    const tx = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
    if (!tx) { console.log(sig, '-> NOT FOUND'); continue; }
    const msg = tx.transaction.message;
    const keys = msg.staticAccountKeys || (msg.getAccountKeys ? msg.getAccountKeys().staticAccountKeys : []);
    const progIds = msg.compiledInstructions
      ? msg.compiledInstructions.map(ix => keys[ix.programIdIndex].toBase58())
      : msg.instructions.map(ix => ix.programId.toBase58());
    console.log(sig);
    console.log('  slot:', tx.slot, '| blockTime:', tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null, '| err:', tx.meta.err, '| fee lamports:', tx.meta.fee);
    console.log('  programs:', [...new Set(progIds)].join(', '));
    console.log('  pre/post SOL balances (first 3 accts):', tx.meta.preBalances.slice(0, 3), '->', tx.meta.postBalances.slice(0, 3));
  }
})().catch(e => { console.error('VERIFY FAILED:', e.message); process.exit(1); });
