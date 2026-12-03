// Complete step 2: buy YES 5 mUSDC on the first live (quickstart) market.
// The market was created by the quickstart re-run (tx finalized on-chain),
// but the script died on the ws-confirmation timeout before the buy ran.
const fs = require('fs');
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
const MARKET = new PublicKey('FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv');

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

async function main() {
  const conn = new Connection(RPC, 'confirmed');
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('./devnet-wallet.json', 'utf8'))));
  console.log(`wallet  ${kp.publicKey.toBase58()}`);
  console.log(`SOL ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL}`);
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

  const m = await client.fetchMarket(MARKET);
  if (!m) throw new Error('market not found on-chain');
  console.log(`market  ${MARKET.toBase58()} | authority ${m.authority.toBase58()} | endTs ${m.endTs.toNumber()} (in ${m.endTs.toNumber() - Math.floor(Date.now() / 1000)}s) | resolved=${m.winningSide}`);
  const before = marketState(m);
  console.log(`YES before ${(before.price * 100).toFixed(2)}%`);

  const amountIn = 5_000_000; // 5 mUSDC raw
  const { output } = estimateSwapOutput(before.x, before.y, before.lEff, amountIn * 0.98, 'yes');
  const minOut = Math.floor(output * 0.99);
  console.log(`quote: in 5 mUSDC -> out ~${(output / 1e6).toFixed(4)} YES, minOut ${minOut}`);

  const pre = [];
  for (const [mint, owner] of [
    [client.yesMint(MARKET), kp.publicKey],
    [client.noMint(MARKET), kp.publicKey],
    [USDC_MINT, DAO],
  ]) {
    const { ix } = await ensureAtaIx(conn, kp, mint, owner);
    if (ix) { pre.push(ix); console.log('ATA to create:', mint.toBase58().slice(0, 8), 'owner', owner.toBase58().slice(0, 8)); }
  }
  const ix = await client.ix.swap({
    signer: kp.publicKey,
    market: MARKET,
    direction: 'usdcToYes',
    amountIn,
    minOutput: minOut,
    creatorAuthority: m.authority,
    collateralMint: USDC_MINT,
  });
  const sig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), ...pre, ix], 'buy YES 5 mUSDC (quickstart market)');
  await sleep(2000);
  const after = await client.fetchMarket(MARKET);
  const yesBal = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(client.yesMint(MARKET), kp.publicKey));
  console.log(`bought  ${yesBal.value.uiAmountString} YES for 5 mUSDC -> YES now ${(marketState(after).price * 100).toFixed(2)}%`);
  console.log(`market link https://pm-amm-devnet.vercel.app/market/${after.marketId.toString()}`);
  console.log(`explorer https://solscan.io/account/${MARKET.toBase58()}?cluster=devnet`);
  console.log('BUY DONE');
}

main().catch((e) => { console.error('BUY FAILED:', e); process.exit(1); });
