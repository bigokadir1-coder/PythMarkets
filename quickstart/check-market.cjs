const { Connection, PublicKey } = require('@solana/web3.js');
(async () => {
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
  const mkt = new PublicKey('65cqk2MgiQFnnRTEERT1QFXiGSuhJxJ8tN7jdWE1DiJT');
  const info = await conn.getAccountInfo(mkt);
  console.log('owner:', info.owner.toBase58(), '| len:', info.data.length, '| lamports:', info.lamports);
  console.log('first 32 bytes (discriminator + start):', info.data.subarray(0, 48).toString('hex'));
  // decode name if market layout: name is at some offset; print ascii runs
  const s = info.data.toString('utf8');
  console.log('utf8 snippet:', JSON.stringify(s.slice(0, 200)));
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
