// Smoke test for the app trade path — devnet only, no real funds.
// Reuses the EXACT helpers the UI uses: src/lib/pm-amm-helpers.ts
// (quoteSwap / minOutput / marketState), compiled with tsc on the fly, and
// the HTTP-only robust send from ../quickstart/send-robust.cjs (the SDK's
// sendAndConfirm uses websockets, broken through the egress proxy).
//
// Flow: ephemeral burner keypair -> pm-AMM faucet claim (mUSDC) -> top up SOL
// from the builder wallet if needed -> buy 1 mUSDC YES on a live market ->
// wait for endTs -> resolve by the Pyth rule with the builder keypair (the
// market authority; the keeper would do this in production) -> claim winnings
// with the burner. Every tx is printed + recorded in smoke-result.json.
// Never prints any private key.
//
// Usage:
//   NODE_USE_ENV_PROXY=1 node scripts/smoke-trade.cjs <marketPda> <marketId> [strike] [direction]
//   (defaults: the market created by the POST /api/create-market test)
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { Connection, Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { getAssociatedTokenAddressSync } = require('@solana/spl-token');
const { PmAmmClient } = require('@pm-amm/sdk');
const { sendTx, computeBudgetIx, ensureAtaIx, sleep } = require('../../quickstart/send-robust.cjs');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const DAO = new PublicKey('4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph');
const FAUCET_URL = 'https://pm-amm-devnet.vercel.app/api/faucet';
const APP_URL = 'http://localhost:3000';

const marketPdaArg = process.argv[2] || 'CNE3boxu6Bo3moBDhnBxiyysLsnjGfGdAz5oU1cyvCs2';
const marketIdArg = Number(process.argv[3] || '44039100724933');
const strikeArg = Number(process.argv[4] || '71');
const directionArg = process.argv[5] || 'above';

const result = { marketPda: marketPdaArg, marketId: marketIdArg, phases: {} };
const resultPath = path.join(__dirname, 'smoke-result.json');
function save() { fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n'); }

async function tokenBalance(conn, mint, owner) {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    return (await conn.getTokenAccountBalance(ata)).value.uiAmountString;
  } catch { return '0 (no ATA / closed)'; }
}

async function main() {
  // 0. Compile the app's TS helpers so the smoke test uses the same code as the UI.
  const helpersDir = path.join(__dirname, '.helpers');
  execSync(
    `npx tsc src/lib/pm-amm-helpers.ts --outDir scripts/.helpers --module esnext --moduleResolution bundler --target es2020 --esModuleInterop --skipLibCheck --declaration false`,
    { cwd: path.join(__dirname, '..'), stdio: 'inherit' },
  );
  const { pathToFileURL } = require('url');
  const { marketState, quoteSwap, minOutput } = await import(
    pathToFileURL(path.join(helpersDir, 'pm-amm-helpers.js')).href
  );
  console.log('helpers compiled from src/lib/pm-amm-helpers.ts (quoteSwap/minOutput/marketState)');

  const conn = new Connection(RPC, 'confirmed');
  const market = new PublicKey(marketPdaArg);
  const builder = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', '..', 'quickstart', 'devnet-wallet.json'), 'utf8'))));
  console.log(`builder ${builder.publicKey.toBase58()}`);

  // 1. Ephemeral burner (in-memory only, never written to disk).
  const burner = Keypair.generate();
  console.log(`burner  ${burner.publicKey.toBase58()} (ephemeral, in-memory only)`);
  result.burner = burner.publicKey.toBase58();

  // 2. Faucet claim for mUSDC.
  const fres = await fetch(FAUCET_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet: burner.publicKey.toBase58(), role: 'player' }),
  });
  const fbody = await fres.json();
  if (!fres.ok) throw new Error(`faucet refused: ${JSON.stringify(fbody)}`);
  console.log(`faucet claim ok: ${fbody.amount} mUSDC + ${fbody.sol ?? 0} SOL (sig ${fbody.signature})`);
  result.phases.faucet = { amount: fbody.amount, sol: fbody.sol ?? 0, signature: fbody.signature };
  await sleep(5000);

  // 3. Top up SOL from the builder wallet if the faucet dripped none (it usually drips 0).
  let sol = (await conn.getBalance(burner.publicKey)) / LAMPORTS_PER_SOL;
  if (sol < 0.02) {
    const ix = SystemProgram.transfer({
      fromPubkey: builder.publicKey, toPubkey: burner.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL,
    });
    const sig = await sendTx(conn, builder, [ix], 'top up burner 0.03 SOL');
    result.phases.solTopUp = { signature: sig, amountSol: 0.03 };
    console.log(`SOL top-up 0.03 from builder: ${sig}`);
    await sleep(2000);
    sol = (await conn.getBalance(burner.publicKey)) / LAMPORTS_PER_SOL;
  }
  const usdc = await tokenBalance(conn, USDC_MINT, burner.publicKey);
  console.log(`burner balances: ${sol} SOL · ${usdc} mUSDC`);
  result.phases.balancesAfterFund = { sol, usdc };

  // 4. Buy 1 mUSDC YES — same quoteSwap/minOutput the market page uses.
  const provider = new AnchorProvider(conn, new Wallet(burner), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  let m = await client.fetchMarket(market);
  if (!m) throw new Error('market not found on-chain');
  console.log(`market endTs ${m.endTs.toNumber()} (in ${m.endTs.toNumber() - Math.floor(Date.now() / 1000)}s), YES ${(marketState(m).price * 100).toFixed(2)}%`);
  const amountIn = 1_000_000; // 1 mUSDC, raw 6dp
  const q = quoteSwap(m, 'usdcToYes', amountIn);
  const minOut = minOutput(q, 100); // 1% slippage, same as the UI
  console.log(`quote: out ${q.out} raw (${(q.out / 1e6).toFixed(6)} YES), fee ${q.fee} raw, minOut ${minOut}`);
  const pre = [];
  for (const [mint, owner] of [
    [client.yesMint(market), burner.publicKey],
    [client.noMint(market), burner.publicKey],
    [USDC_MINT, DAO],
    [USDC_MINT, m.authority], // creator fee ATA (burner != creator here)
  ]) {
    const { ix } = await ensureAtaIx(conn, burner, mint, owner);
    if (ix) pre.push(ix);
  }
  const swapIx = await client.ix.swap({
    signer: burner.publicKey, market, direction: 'usdcToYes',
    amountIn, minOutput: minOut, creatorAuthority: m.authority, collateralMint: USDC_MINT,
  });
  const buySig = await sendTx(conn, burner, [computeBudgetIx(1_400_000), ...pre, swapIx], 'smoke buy YES 1 mUSDC');
  console.log(`BUY tx ${buySig} https://solscan.io/tx/${buySig}?cluster=devnet`);
  result.phases.buy = { signature: buySig, amountUsdc: 1, side: 'yes', quotedOutRaw: q.out, minOut };
  await sleep(3000);
  m = await client.fetchMarket(market);
  const yesBal = await tokenBalance(conn, client.yesMint(market), burner.publicKey);
  console.log(`bought ${yesBal} YES; YES now ${(marketState(m).price * 100).toFixed(2)}%`);
  result.phases.buy.yesBalance = yesBal;
  save();

  // 5. Wait for endTs, then resolve by the Pyth rule. The keeper does this in
  // production; here the builder keypair (market authority) does it so the
  // claim path can be verified too. If the keeper already resolved it, skip.
  const endTs = m.endTs.toNumber();
  while (Math.floor(Date.now() / 1000) < endTs + 10) {
    const left = endTs + 10 - Math.floor(Date.now() / 1000);
    if (left % 60 === 0 || left < 15) console.log(`waiting for endTs... ${left}s left`);
    await sleep(15000);
  }
  m = await client.fetchMarket(market);
  if (!m.resolved) {
    const pres = await fetch(`${APP_URL}/api/pyth?feed=SOL/USD`);
    const pdata = await pres.json();
    const price = pdata.price;
    const yesWins = directionArg === 'above' ? price > strikeArg : price < strikeArg;
    const side = yesWins ? 'yes' : 'no';
    console.log(`Pyth SOL/USD at expiry: $${price} vs strike $${strikeArg} (${directionArg}) -> resolve ${side.toUpperCase()}`);
    const resIx = await client.ix.resolveMarket({ signer: builder.publicKey, market, side });
    const resSig = await sendTx(conn, builder, [computeBudgetIx(400_000), resIx], `smoke resolve ${side}`);
    console.log(`RESOLVE ${side} tx ${resSig} https://solscan.io/tx/${resSig}?cluster=devnet`);
    result.phases.resolve = { signature: resSig, side, pythPrice: price, strike: strikeArg, direction: directionArg };
    save();
  } else {
    console.log(`market already resolved on-chain (winningSide=${m.winningSide}) — keeper got there first`);
    result.phases.resolve = { skipped: 'already resolved by keeper', winningSide: m.winningSide };
    save();
  }

  // 6. Claim winnings with the burner (burns ALL YES+NO, pays 1 mUSDC per winner).
  await sleep(3000);
  const claimIx = await client.ix.claimWinnings({ signer: burner.publicKey, market, collateralMint: USDC_MINT });
  const claimSig = await sendTx(conn, burner, [computeBudgetIx(1_400_000), claimIx], 'smoke claim winnings');
  console.log(`CLAIM tx ${claimSig} https://solscan.io/tx/${claimSig}?cluster=devnet`);
  result.phases.claim = { signature: claimSig };
  await sleep(3000);
  m = await client.fetchMarket(market);
  const usdcAfter = await tokenBalance(conn, USDC_MINT, burner.publicKey);
  const yesAfter = await tokenBalance(conn, client.yesMint(market), burner.publicKey);
  console.log(`final: winningSide=${m.winningSide} (1=YES, 2=NO) | YES=${yesAfter} | mUSDC=${usdcAfter}`);
  result.phases.claim.usdcAfter = usdcAfter;
  result.phases.claim.yesAfter = yesAfter;
  result.phases.claim.winningSide = m.winningSide;
  save();
  console.log('SMOKE COMPLETE — result in scripts/smoke-result.json');
}

main().catch((e) => { console.error('SMOKE FAILED:', e); save(); process.exit(1); });
