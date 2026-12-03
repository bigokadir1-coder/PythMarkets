// Resolve + claim the FIRST live (quickstart) market — devnet only.
// Market: PDA FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv, id 74121482975792
// endTs 1796268793 = 2026-12-03 10:33:13 WIB. Holds 9.50654 YES bought for 5 mUSDC.
// This is a mechanics demo market (no real-world question): resolve YES, the side
// we hold, then claim — same pattern as cycle-300-robust.cjs, which already
// proved resolve YES + claim on the Cycle360 market.
// Run ONLY after endTs:  node resolve-quickstart.cjs   (with NODE_USE_ENV_PROXY=1)
// Uses send-robust.cjs (HTTP-only send; wss is broken through the egress proxy).
// Never prints secrets. Devnet only — never reuse the wallet on mainnet.
const fs = require('fs');
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { getAssociatedTokenAddressSync } = require('@solana/spl-token');
const { PmAmmClient } = require('@pm-amm/sdk');
const { sendTx, computeBudgetIx, sleep } = require('./send-robust.cjs');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const MARKET = new PublicKey('FgBa2cyVtaXL9uPUXy2Y3vGk1RWFgZNC86R6hvkugTxv');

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
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

  let m = await client.fetchMarket(MARKET);
  const endTs = m.endTs.toNumber();
  console.log(`market  ${MARKET.toBase58()} | endTs ${endTs} | resolved side=${m.winningSide} (0=unresolved, 1=YES, 2=NO)`);
  console.log(`YES held before: ${await tokenBalance(conn, client.yesMint(MARKET), kp.publicKey)}`);

  // Wait past endTs (+10 s buffer), polling every 15 s — same as cycle script.
  while (Math.floor(Date.now() / 1000) < endTs + 10) {
    const left = endTs + 10 - Math.floor(Date.now() / 1000);
    console.log(`waiting for endTs... ${left}s left`);
    await sleep(15000);
  }

  m = await client.fetchMarket(MARKET);
  if (Number(m.winningSide) === 0) {
    const resIx = await client.ix.resolveMarket({ signer: kp.publicKey, market: MARKET, side: 'yes' });
    const resolveSig = await sendTx(conn, kp, [computeBudgetIx(400_000), resIx], 'resolve quickstart YES');
    console.log(`resolve YES tx ${resolveSig} https://solscan.io/tx/${resolveSig}?cluster=devnet`);
  } else {
    console.log(`already resolved side=${m.winningSide}, skipping resolve`);
  }

  const claimIx = await client.ix.claimWinnings({ signer: kp.publicKey, market: MARKET, collateralMint: USDC_MINT });
  const claimSig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), claimIx], 'claim quickstart winnings');
  console.log(`claim tx ${claimSig} https://solscan.io/tx/${claimSig}?cluster=devnet`);

  await sleep(2000);
  m = await client.fetchMarket(MARKET);
  const usdc = await tokenBalance(conn, USDC_MINT, kp.publicKey);
  const yesAfter = await tokenBalance(conn, client.yesMint(MARKET), kp.publicKey);
  console.log(`final: resolved side=${m.winningSide} | YES balance=${yesAfter} | mUSDC balance=${usdc} | SOL=${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL}`);
  console.log('QUICKSTART RESOLVE+CLAIM COMPLETE');
}

main().catch((e) => { console.error('RESOLVE+CLAIM FAILED:', e); process.exit(1); });
