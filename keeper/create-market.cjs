// Create a keeper-owned price market + register it for auto-resolution.
// Reuses the proven create/buy pattern from quickstart/cycle-300-robust.cjs
// (robust HTTP-only send; duration STRICTLY > 300 s, so 360 s minimum).
//
// Usage (devnet only):
//   NODE_USE_ENV_PROXY=1 node create-market.cjs --feed SOL/USD --strike 71 \
//     --direction above --duration 360 --deposit 10 --buy 2 --side yes \
//     --name "SOL above $71 in 6 min?"
//   --strike auto  -> strike = live Pyth price rounded to nearest $0.50
//                     (SOL/ETH) or $50 (BTC), i.e. near spot so the outcome
//                     is genuinely decided by the feed at endTs.
//   --buy 0        -> no trade (market only).
// The market is created by the KEEPER keypair, so the keeper is
// market.authority and the ONLY key that can resolve it. The entry is
// appended to keeper/markets.json with status "live".
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { getAssociatedTokenAddressSync } = require('@solana/spl-token');
const { PmAmmClient } = require('@pm-amm/sdk');
const { i80f48ToNumber, priceFromReserves, estimateSwapOutput } = require('@pm-amm/sdk/math');
const { sendTx, computeBudgetIx, ensureAtaIx, sleep } = require('./send-robust.cjs');
const { PYTH_FEEDS, readPythPrice } = require('./pyth.cjs');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const DAO = new PublicKey('4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph');
const KEYPAIR_PATH = process.env.KEEPER_KEYPAIR_PATH
  || path.join(__dirname, '..', 'quickstart', 'devnet-wallet.json');
const REGISTRY_PATH = process.env.KEEPER_REGISTRY || path.join(__dirname, 'markets.json');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function randomU48() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let n = 0; for (let i = 0; i < 6; i++) n = n * 256 + bytes[i];
  return n;
}
function marketState(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
  const x = i80f48ToNumber(m.reserveYes) * (lEff / lLast);
  const y = i80f48ToNumber(m.reserveNo) * (lEff / lLast);
  return { x, y, lEff, price: priceFromReserves(x, y, lEff) };
}
async function tokenBalance(conn, mint, owner) {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    return (await conn.getTokenAccountBalance(ata)).value.uiAmountString;
  } catch { return '0 (no ATA / closed)'; }
}

async function main() {
  const feedName = arg('--feed', 'SOL/USD');
  const feed = PYTH_FEEDS[feedName];
  if (!feed) throw new Error(`unknown feed ${feedName} (SOL/USD | BTC/USD | ETH/USD)`);
  const direction = arg('--direction', 'above');
  if (direction !== 'above' && direction !== 'below') throw new Error('--direction must be above|below');
  const duration = parseInt(arg('--duration', '360'), 10);
  if (duration <= 300) throw new Error(`duration must be STRICTLY > 300 s (got ${duration}) — on-chain InvalidDuration otherwise`);
  const deposit = parseFloat(arg('--deposit', '10'));
  const buy = parseFloat(arg('--buy', '2'));
  const buySide = arg('--side', 'yes');
  const nameArg = arg('--name', null);

  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR_PATH, 'utf8'))));
  const conn = new Connection(RPC, 'confirmed');
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  console.log(`wallet ${kp.publicKey.toBase58()} | SOL ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL} | mUSDC ${await tokenBalance(conn, USDC_MINT, kp.publicKey)}`);

  // Live Pyth read first — strike is picked from the real feed, not guessed.
  const p = await readPythPrice(conn, feed.account, { feedId: feed.id, maxAgeSeconds: 120, maxConfidenceBps: 50 });
  console.log(`Pyth ${feedName} $${p.price} (publish_time ${p.publishTime}, age ${p.ageSeconds}s, conf $${p.conf}, verif ${p.verificationLevel})`);
  let strike;
  const strikeArg = arg('--strike', 'auto');
  if (strikeArg === 'auto') {
    const step = feedName === 'BTC/USD' ? 50 : 0.5;
    strike = Math.round(p.price / step) * step;
  } else {
    strike = parseFloat(strikeArg);
  }
  if (!Number.isFinite(strike) || strike <= 0) throw new Error(`bad strike ${strikeArg}`);
  const name = nameArg || `${feedName.split('/')[0]} ${direction === 'above' ? 'above' : 'below'} $${strike} in ${Math.round(duration / 60)} min?`;
  console.log(`strike $${strike} (${direction}) | name "${name}" | duration ${duration}s | deposit ${deposit} mUSDC`);

  const marketId = randomU48();
  const market = client.marketPda(marketId);
  const endTs = Math.floor(Date.now() / 1000) + duration;
  const initIx = await client.ix.initializeMarket({
    authority: kp.publicKey, marketId, endTs, name,
    initialPriceBps: 5000, collateralMint: USDC_MINT,
  });
  const depIx = await client.ix.depositLiquidity({
    signer: kp.publicKey, market, amount: Math.round(deposit * 1_000_000), collateralMint: USDC_MINT,
  });
  const createSig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), initIx, depIx], 'create price market');
  console.log(`market ${market.toBase58()} (id ${marketId})`);
  console.log(`link https://pm-amm-devnet.vercel.app/market/${marketId}`);
  console.log(`explorer https://solscan.io/account/${market.toBase58()}?cluster=devnet`);
  console.log(`create tx ${createSig} https://solscan.io/tx/${createSig}?cluster=devnet`);

  let buySig = null; let bought = null;
  if (buy > 0) {
    const m = await client.fetchMarket(market);
    const before = marketState(m);
    const amountIn = Math.round(buy * 1_000_000);
    const { output } = estimateSwapOutput(before.x, before.y, before.lEff, amountIn * 0.98, buySide);
    const minOut = Math.floor(output * 0.99);
    const pre = [];
    for (const [mint, owner] of [
      [client.yesMint(market), kp.publicKey],
      [client.noMint(market), kp.publicKey],
      [USDC_MINT, DAO],
    ]) {
      const { ix } = await ensureAtaIx(conn, kp, mint, owner);
      if (ix) pre.push(ix);
    }
    const swapIx = await client.ix.swap({
      signer: kp.publicKey, market, direction: buySide === 'yes' ? 'usdcToYes' : 'usdcToNo',
      amountIn, minOutput: minOut, creatorAuthority: kp.publicKey, collateralMint: USDC_MINT,
    });
    buySig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), ...pre, swapIx], `buy ${buySide.toUpperCase()} ${buy} mUSDC`);
    await sleep(2000);
    bought = await tokenBalance(conn, buySide === 'yes' ? client.yesMint(market) : client.noMint(market), kp.publicKey);
    const m2 = await client.fetchMarket(market);
    console.log(`buy ${buySide.toUpperCase()} tx ${buySig} https://solscan.io/tx/${buySig}?cluster=devnet`);
    console.log(`bought ${bought} ${buySide.toUpperCase()}; YES now ${(marketState(m2).price * 100).toFixed(2)}%`);
  }

  const reg = fs.existsSync(REGISTRY_PATH) ? JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8')) : { version: 1, markets: [] };
  const entry = {
    marketPda: market.toBase58(), marketId, name, feed: feedName,
    feedId: feed.id, feedAccount: feed.account, strike, direction, endTs,
    depositUsdc: deposit, buyUsdc: buy, buySide, bought,
    createdTx: createSig, buyTx: buySig,
    pythAtCreation: { price: p.price, publishTime: p.publishTime, ageSeconds: p.ageSeconds, conf: p.conf },
    status: 'live', createdAt: new Date().toISOString(),
    link: `https://pm-amm-devnet.vercel.app/market/${marketId}`,
  };
  reg.markets.push(entry);
  reg.updated = new Date().toISOString();
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(reg, null, 2) + '\n');
  console.log(`registered in ${REGISTRY_PATH} (status live, endTs ${endTs} = ${new Date(endTs * 1000).toISOString()})`);
  console.log(JSON.stringify(entry, null, 2));
}

main().catch((e) => { console.error('CREATE FAILED:', e); process.exit(1); });
