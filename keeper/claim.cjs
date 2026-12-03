// Claim winnings for a resolved keeper market + record the recovery.
// claimWinnings burns ALL YES+NO held and pays 1 mUSDC per winning token
// (verified PHASE2 §2: the handler ignores its _amount argument).
// Usage: NODE_USE_ENV_PROXY=1 node claim.cjs --market <PDA> [--registry ./markets.json]
// Prints mUSDC before/after so the recovered amount is exact.
const fs = require('fs');
const path = require('path');
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { getAssociatedTokenAddressSync } = require('@solana/spl-token');
const { PmAmmClient } = require('@pm-amm/sdk');
const { sendTx, computeBudgetIx, sleep } = require('./send-robust.cjs');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const KEYPAIR_PATH = process.env.KEEPER_KEYPAIR_PATH
  || path.join(__dirname, '..', 'quickstart', 'devnet-wallet.json');
const REGISTRY_PATH = process.env.KEEPER_REGISTRY || path.join(__dirname, 'markets.json');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
async function tokenBalance(conn, mint, owner) {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    return (await conn.getTokenAccountBalance(ata)).value.uiAmountString;
  } catch { return '0 (no ATA / closed)'; }
}

async function main() {
  const marketPda = arg('--market', null);
  if (!marketPda) throw new Error('--market <PDA> required');
  const market = new PublicKey(marketPda);
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR_PATH, 'utf8'))));
  const conn = new Connection(RPC, 'confirmed');
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  const m = await client.fetchMarket(market);
  console.log(`market ${marketPda} | resolved side=${m.winningSide} (0=unresolved, 1=YES, 2=NO)`);
  if (Number(m.winningSide) === 0) throw new Error('market not resolved yet — keeper must resolve first');
  const yesBefore = await tokenBalance(conn, client.yesMint(market), kp.publicKey);
  const noBefore = await tokenBalance(conn, client.noMint(market), kp.publicKey);
  const usdcBefore = await tokenBalance(conn, USDC_MINT, kp.publicKey);
  console.log(`before claim: YES ${yesBefore} | NO ${noBefore} | mUSDC ${usdcBefore}`);
  const claimIx = await client.ix.claimWinnings({ signer: kp.publicKey, market, collateralMint: USDC_MINT });
  const sig = await sendTx(conn, kp, [computeBudgetIx(1_400_000), claimIx], 'claim winnings');
  console.log(`claim tx ${sig} https://solscan.io/tx/${sig}?cluster=devnet`);
  await sleep(2000);
  const usdcAfter = await tokenBalance(conn, USDC_MINT, kp.publicKey);
  const recovered = (parseFloat(usdcAfter) - parseFloat(usdcBefore)).toFixed(6);
  console.log(`after claim: mUSDC ${usdcAfter} | recovered ${recovered} mUSDC | SOL ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL}`);
  if (fs.existsSync(REGISTRY_PATH)) {
    const reg = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    const entry = reg.markets.find((e) => e.marketPda === marketPda);
    if (entry) {
      entry.status = 'claimed';
      entry.claim = { tx: sig, mUsdcBefore: usdcBefore, mUsdcAfter: usdcAfter, mUsdcRecovered: recovered, claimedAt: new Date().toISOString(), solscan: `https://solscan.io/tx/${sig}?cluster=devnet` };
      reg.updated = new Date().toISOString();
      fs.writeFileSync(REGISTRY_PATH, JSON.stringify(reg, null, 2) + '\n');
      console.log(`registry updated: status claimed, recovered ${recovered} mUSDC`);
    }
  }
  console.log(JSON.stringify({ market: marketPda, winningSide: Number(m.winningSide), claimTx: sig, mUsdcRecovered: recovered }));
}

main().catch((e) => { console.error('CLAIM FAILED:', e); process.exit(1); });
