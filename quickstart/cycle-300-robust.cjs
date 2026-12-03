// Full 300 s market cycle — ROBUST version (HTTP-only send, no websocket).
// create (300 s) -> buy YES -> wait past endTs -> resolveMarket("yes") -> claimWinnings
// Prints every signature + market PDA + final balances. Never prints secrets.
const fs = require('fs');
const crypto = require('crypto');
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { getAssociatedTokenAddressSync } = require('@solana/spl-token');
const { PmAmmClient } = require('@pm-amm/sdk');
const { i80f48ToNumber, priceFromReserves, estimateSwapOutput } = require('@pm-amm/sdk/math');
const { sendTx, computeBudgetIx, ensureAtaIx, sleep } = require('./send-robust.cjs');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const DAO = new PublicKey('4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph');

function randomU48() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let n = 0;
  for (let i = 0; i < 6; i++) n = n * 256 + bytes[i];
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
  } catch {
    return '0 (no ATA / closed)';
  }
}

async function main() {
  const conn = new Connection(RPC, 'confirmed');
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('./devnet-wallet.json', 'utf8'))));
  console.log(`wallet  ${kp.publicKey.toBase58()}`);
  console.log(`SOL start ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL}`);
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

  // 1. create a 360 s market, 10 mUSDC deposit.
  // NOTE: on-chain check is end_ts > now + 300 (STRICT), so exactly 300 s
  // fails InvalidDuration (6012). 360 s clears it with clock-skew margin.
  const marketId = randomU48();
  const market = client.marketPda(marketId);
  const endTs = Math.floor(Date.now() / 1000) + 360;
  const name = `Cycle360 ${new Date().toISOString().slice(0, 16)}`;
  const initIx = await client.ix.initializeMarket({
    authority: kp.publicKey, marketId, endTs, name,
    initialPriceBps: 5000, collateralMint: USDC_MINT,
  });
  const depIx = await client.ix.depositLiquidity({
    signer: kp.publicKey, market, amount: 10_000_000, collateralMint: USDC_MINT,
  });
  const createSig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), initIx, depIx], 'create 300s market');
  console.log(`market  ${market.toBase58()} (id ${marketId})`);
  console.log(`link    https://pm-amm-devnet.vercel.app/market/${marketId}`);
  console.log(`explorer https://solscan.io/account/${market.toBase58()}?cluster=devnet`);
  console.log(`create tx ${createSig} https://solscan.io/tx/${createSig}?cluster=devnet`);

  // 2. buy YES with 2 mUSDC
  let m = await client.fetchMarket(market);
  const before = marketState(m);
  const amountIn = 2_000_000;
  const { output } = estimateSwapOutput(before.x, before.y, before.lEff, amountIn * 0.98, 'yes');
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
    signer: kp.publicKey, market, direction: 'usdcToYes',
    amountIn, minOutput: minOut, creatorAuthority: kp.publicKey, collateralMint: USDC_MINT,
  });
  const buySig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), ...pre, swapIx], 'buy YES 2 mUSDC (cycle market)');
  console.log(`buy YES tx ${buySig} https://solscan.io/tx/${buySig}?cluster=devnet`);
  await sleep(2000);
  m = await client.fetchMarket(market);
  const yesBal = await tokenBalance(conn, client.yesMint(market), kp.publicKey);
  console.log(`bought  ${yesBal} YES; YES now ${(marketState(m).price * 100).toFixed(2)}%`);

  // 3. wait past endTs (+10 s buffer), polling every 15 s
  const end = m.endTs.toNumber();
  while (Math.floor(Date.now() / 1000) < end + 10) {
    const left = end + 10 - Math.floor(Date.now() / 1000);
    console.log(`waiting for endTs... ${left}s left`);
    await sleep(15000);
  }

  // 4. resolve YES (we hold YES — mechanics test; real keeper resolves by Pyth rule)
  const resIx = await client.ix.resolveMarket({ signer: kp.publicKey, market, side: 'yes' });
  const resolveSig = await sendTx(conn, kp, [computeBudgetIx(400_000), resIx], 'resolve YES');
  console.log(`resolve YES tx ${resolveSig} https://solscan.io/tx/${resolveSig}?cluster=devnet`);

  // 5. claim winnings: burns ALL YES+NO, pays 1 mUSDC per winning token
  const claimIx = await client.ix.claimWinnings({ signer: kp.publicKey, market, collateralMint: USDC_MINT });
  const claimSig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), claimIx], 'claim winnings');
  console.log(`claim tx ${claimSig} https://solscan.io/tx/${claimSig}?cluster=devnet`);
  await sleep(2000);
  m = await client.fetchMarket(market);
  const usdc = await tokenBalance(conn, USDC_MINT, kp.publicKey);
  const yesAfter = await tokenBalance(conn, client.yesMint(market), kp.publicKey);
  console.log(`final: resolved side=${m.winningSide} (0=unresolved, 1=YES, 2=NO) | YES balance=${yesAfter} | mUSDC balance=${usdc} | SOL=${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL}`);
  console.log('CYCLE COMPLETE');
}

main().catch((e) => { console.error('CYCLE FAILED:', e); process.exit(1); });
