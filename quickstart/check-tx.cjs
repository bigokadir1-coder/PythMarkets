const { Connection } = require('@solana/web3.js');
(async () => {
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
  const sig = '3zBhB9eDKiM8ickdPzrtJL2ofZ1sqQLsJmYzQoFN1uJ3mZoq4ArQiNbz249Ur2JZBkB8U6A1QzmRJrtr4CBtUjrR';
  const st = await conn.getSignatureStatuses([sig]);
  console.log('status:', JSON.stringify(st.value[0]));
  const tx = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
  if (!tx) { console.log('tx not found yet'); return; }
  console.log('slot:', tx.slot, 'err:', JSON.stringify(tx.meta.err));
  console.log('accountKeys:');
  tx.transaction.message.accountKeys.forEach((k, i) => console.log(' ', i, k.toBase58(), 'signer:', tx.transaction.message.header.numRequiredSignatures > i, 'writable:', tx.transaction.message.isAccountWritable(i)));
  console.log('logs:', (tx.meta.logMessages || []).join('\n  '));
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
