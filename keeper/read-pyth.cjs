// One-off live Pyth read (devnet): prints price + publish_time + age for a feed.
// Usage: NODE_USE_ENV_PROXY=1 node read-pyth.cjs [SOL/USD|BTC/USD|ETH/USD]
const { Connection } = require('@solana/web3.js');
const { PYTH_FEEDS, readPythPrice } = require('./pyth.cjs');
(async () => {
  const feedName = process.argv[2] || 'SOL/USD';
  const feed = PYTH_FEEDS[feedName];
  if (!feed) throw new Error(`unknown feed ${feedName}`);
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
  const p = await readPythPrice(conn, feed.account, { feedId: feed.id, maxAgeSeconds: 120, maxConfidenceBps: 50 });
  console.log(JSON.stringify({ feed: feedName, account: feed.account, price: p.price, conf: p.conf, exponent: p.exponent, publishTime: p.publishTime, publishTimeISO: new Date(p.publishTime * 1000).toISOString(), ageSeconds: p.ageSeconds, verificationLevel: p.verificationLevel }));
})().catch((e) => { console.error('PYTH READ FAILED:', e.message); process.exit(1); });
