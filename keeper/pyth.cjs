// Minimal Pyth PriceUpdateV2 reader (push-oracle model, post Aug-2026 cutover).
// CJS port of app/src/lib/pyth.ts — reads the fixed sponsored feed account
// straight from devnet RPC. No Hermes, no API key, no per-tick scan.
//
// Layout: discriminator 8 B (22f123639d7ef4cd), write_authority 32 B,
// verification level u8 @ byte 40 (1 = Full), then PriceFeedMessage @ 41:
// feed_id 32 B, price i64 @ 73, conf u64 @ 81, exponent i32 @ 89,
// publish_time i64 @ 93.
const { PublicKey } = require('@solana/web3.js');

const PRICE_UPDATE_V2_DISC = '22f123639d7ef4cd';
const PYTH_RECEIVER_PROGRAM = new PublicKey('rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ');

// Verified live on devnet 2026-12-03 (PHASE1.md §3). NEVER scan per tick:
// SOL/USD alone has ~65k PriceUpdateV2 accounts, mostly ancient.
const PYTH_FEEDS = {
  'SOL/USD': {
    id: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
    account: '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE',
  },
  'BTC/USD': {
    id: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
    account: '3YS63W2VRk5WhNfjmDd2j1bzPCVcBTXWJs5AFvcN1G4N',
  },
  'ETH/USD': {
    id: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
    account: '42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC',
  },
};

function decodePriceUpdateV2(data, expectedFeedId) {
  if (data.length < 101) throw new Error(`PriceUpdateV2 too short: ${data.length} bytes`);
  if (Buffer.from(data.subarray(0, 8)).toString('hex') !== PRICE_UPDATE_V2_DISC) {
    throw new Error('not a PriceUpdateV2 account');
  }
  const verificationLevel = data[40];
  const feedId = Buffer.from(data.subarray(41, 73)).toString('hex');
  if (expectedFeedId && feedId !== expectedFeedId.toLowerCase()) {
    throw new Error(`feed mismatch: account holds ${feedId}, expected ${expectedFeedId}`);
  }
  const priceRaw = data.readBigInt64LE(73);
  const confRaw = data.readBigUInt64LE(81);
  const exponent = data.readInt32LE(89);
  // Garbage-exponent trap (PHASE1 §3): a non-feed account can carry an
  // exponent ~1e9; 10 ** that spins CPU forever / yields Infinity.
  // Pyth exponents are small and negative — reject anything outside [-18, 0].
  if (exponent > 0 || exponent < -18) {
    throw new Error(`implausible Pyth exponent ${exponent} — not a live feed account`);
  }
  const publishTime = Number(data.readBigInt64LE(93));
  const scale = 10 ** exponent;
  return {
    feedId,
    price: Number(priceRaw) * scale,
    priceRaw,
    conf: Number(confRaw) * scale,
    exponent,
    publishTime,
    ageSeconds: Math.floor(Date.now() / 1000) - publishTime,
    verificationLevel,
  };
}

// Read + validate one fixed Pyth push-feed account. Throws on stale /
// wide-conf / wrong feed / partly verified — the caller must SKIP, never guess.
async function readPythPrice(conn, feedAccount, opts) {
  const { feedId, maxAgeSeconds = 120, maxConfidenceBps = 50 } = opts;
  const info = await conn.getAccountInfo(new PublicKey(feedAccount), 'confirmed');
  if (!info) throw new Error(`no price feed account at ${feedAccount}`);
  if (!info.owner.equals(PYTH_RECEIVER_PROGRAM)) {
    throw new Error('feed account not owned by Pyth receiver program');
  }
  const p = decodePriceUpdateV2(Buffer.from(info.data), feedId);
  if (p.verificationLevel !== 1) throw new Error('price update only partly verified (level != 1)');
  if (p.ageSeconds > maxAgeSeconds) {
    throw new Error(`price is ${p.ageSeconds}s old (max ${maxAgeSeconds}s)`);
  }
  if (p.price <= 0 || (p.conf * 10000) / p.price > maxConfidenceBps) {
    throw new Error(`price confidence too wide: conf $${p.conf} on price $${p.price}`);
  }
  return p;
}

module.exports = { PYTH_FEEDS, PYTH_RECEIVER_PROGRAM, decodePriceUpdateV2, readPythPrice };
