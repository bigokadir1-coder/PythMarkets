const { Connection, PublicKey } = require('@solana/web3.js');
(async () => {
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
  const addrs = [
    '65cqk2MgiQFnnRTEERT1QFXiGSuhJxJ8tN7jdWE1DiJT',
    '65WjQ5TbzheJ5QAq7FewX6W6pYrmPuyem9sRcbBg82Z1',
    '7yzu1mmh9q2YZUEMm1FVjw5hFFEX29knfH1r7aWrood1',
    'BWjvs28tk7EYSeEnHUB666EBpHH3yW5KCWQXeTc5vjo2',
    'EWLkMphDf6Sw6UtARPgrtLMq7SseruUTiSLuM2txTt1C',
    'FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv',
    'GR3UpWCrMaYEdBwXwu2Pq7GK3e2KZ4Pr3cyi5DRdeZ13',
    'HAxzEzkJoZCisZxWfSWfn6E8XqU125hyQ68gvRw19xLY',
  ];
  for (const a of addrs) {
    const info = await conn.getAccountInfo(new PublicKey(a));
    if (!info) { console.log(a, '-> null'); continue; }
    console.log(a, '| owner:', info.owner.toBase58(), '| len:', info.data.length);
  }
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
