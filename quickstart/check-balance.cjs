const { Connection, PublicKey } = require('@solana/web3.js');
(async () => {
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
  const pub = new PublicKey('6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh');
  const lamports = await conn.getBalance(pub);
  console.log('SOL balance:', lamports / 1e9, 'SOL (' + lamports + ' lamports)');
  const sigs = await conn.getSignaturesForAddress(pub, { limit: 5 });
  console.log('Recent signatures:');
  for (const s of sigs) console.log(' ', s.signature, '| slot', s.slot, '|', s.blockTime ? new Date(s.blockTime * 1000).toISOString() : 'no-time');
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
