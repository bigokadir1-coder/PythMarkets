// PythMarkets keeper — auto-resolves keeper-created pm-AMM price markets
// on Solana DEVNET from the live Pyth push feed. Devnet only, no real funds.
//
// How it works (see PHASE1.md §3 + §5, app/src/lib/keeper.ts):
//  1. Every 15 s (devnet RPC is rate-limited — never poll faster), load
//     keeper/markets.json fresh and look at markets with status "live"
//     whose endTs has passed.
//  2. For each: re-fetch the market on-chain and re-check `resolved`
//     (winningSide == 0) AND authority == keeper pubkey immediately
//     before sending. Only the market creator key can call resolveMarket
//     — markets created by anyone else are out of reach by design.
//  3. Read the FIXED sponsored Pyth push account for the market's feed
//     (never scan per tick). Require verification level 1, age <= 120 s,
//     confidence <= 50 bps, exponent in [-18, 0]. If unusable: SKIP and
//     retry next tick — NEVER resolve on a stale/unusable price.
//  4. Decide: direction "above" -> YES wins iff price > strike; a tie
//     (price == strike) resolves NO by convention. Direction "below" ->
//     YES wins iff price < strike; tie -> NO. One tx per market.
//  5. Resolve via robust HTTP-only send (send-robust.cjs — websocket
//     confirmation is broken through the egress proxy), log market +
//     Pyth price (value, publish_time, age) + side + signature, and
//     persist the resolution into markets.json. Never double-resolve.
//
// Usage:
//   NODE_USE_ENV_PROXY=1 node keeper.cjs            # daemon, poll every 15 s
//   NODE_USE_ENV_PROXY=1 node keeper.cjs --once     # single pass, then exit
//   KEEPER_KEYPAIR_PATH=... node keeper.cjs          # default: ../quickstart/devnet-wallet.json
//   KEEPER_REGISTRY=... node keeper.cjs              # default: ./markets.json
//   KEEPER_POLL_SECS=15 node keeper.cjs
//
// Safety: keypair file must be chmod 600; the private key is NEVER printed
// or logged. Devnet only — never point this at mainnet.
const fs = require('fs');
const path = require('path');
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { PmAmmClient } = require('@pm-amm/sdk');
const { sendTx, computeBudgetIx, sleep } = require('./send-robust.cjs');
const { PYTH_FEEDS, readPythPrice } = require('./pyth.cjs');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');

const KEYPAIR_PATH = process.env.KEEPER_KEYPAIR_PATH
  || path.join(__dirname, '..', 'quickstart', 'devnet-wallet.json');
const REGISTRY_PATH = process.env.KEEPER_REGISTRY || path.join(__dirname, 'markets.json');
const LOG_PATH = path.join(__dirname, 'keeper.log');
const POLL_MS = (parseInt(process.env.KEEPER_POLL_SECS || '15', 10) || 15) * 1000;
const ONCE = process.argv.includes('--once');

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG_PATH, line + '\n'); } catch (_) { /* log file best-effort */ }
}

function loadRegistry() {
  if (!fs.existsSync(REGISTRY_PATH)) return { version: 1, markets: [] };
  return JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
}

function saveRegistry(reg) {
  reg.updated = new Date().toISOString();
  const tmp = REGISTRY_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(reg, null, 2) + '\n');
  fs.renameSync(tmp, REGISTRY_PATH);
}

function decideSide(direction, price, strike) {
  // Tie -> NO by convention (documented in PHASE1 §5 + on the market page).
  if (direction === 'above') return price > strike ? 'yes' : 'no';
  if (direction === 'below') return price < strike ? 'yes' : 'no';
  throw new Error(`unknown direction ${direction}`);
}

async function tick(client, kp) {
  const reg = loadRegistry();
  const now = Math.floor(Date.now() / 1000);
  let changed = false;
  for (const entry of reg.markets) {
    // Entries written by other tools may omit `status` (e.g. a creation-form
    // entry with autoResolve: true). Treat a missing status as live; only an
    // explicit resolved/claimed status skips. The on-chain re-check below is
    // the real double-resolve guard, so this can never resolve twice.
    const status = entry.status || 'live';
    if (status !== 'live') continue;
    if (now < entry.endTs) continue; // not due yet — keeper keeps watching
    const pda = new PublicKey(entry.marketPda);
    log(`due: ${entry.name} | market ${entry.marketPda} (id ${entry.marketId}) | feed ${entry.feed} strike $${entry.strike} ${entry.direction}`);
    let m;
    try {
      m = await client.fetchMarket(pda);
    } catch (e) {
      log(`  SKIP fetchMarket failed: ${e.message}`);
      continue;
    }
    // Re-check resolved + authority on-chain, immediately before sending.
    if (Number(m.winningSide) !== 0) {
      log(`  already resolved on-chain side=${m.winningSide} — marking resolved, never double-resolving`);
      entry.status = 'resolved';
      entry.resolution = entry.resolution || { side: Number(m.winningSide) === 1 ? 'yes' : 'no', note: 'found already resolved on-chain' };
      changed = true;
      continue;
    }
    if (!m.authority.equals(kp.publicKey)) {
      log(`  SKIP keeper ${kp.publicKey.toBase58()} is not market authority ${m.authority.toBase58()}`);
      continue;
    }
    // Read the fixed Pyth account for this feed; skip on any unusable price.
    const feed = PYTH_FEEDS[entry.feed];
    if (!feed) { log(`  SKIP unknown feed ${entry.feed}`); continue; }
    let p;
    try {
      p = await readPythPrice(client.connection, feed.account, {
        feedId: feed.id, maxAgeSeconds: 120, maxConfidenceBps: 50,
      });
    } catch (e) {
      log(`  SKIP unusable Pyth price (${entry.feed}): ${e.message} — retry next tick`);
      continue;
    }
    const side = decideSide(entry.direction, p.price, entry.strike);
    log(`  Pyth ${entry.feed} $${p.price} (publish_time ${p.publishTime}, age ${p.ageSeconds}s, conf $${p.conf}, verif ${p.verificationLevel}) | strike $${entry.strike} ${entry.direction} -> resolve ${side.toUpperCase()}`);
    try {
      const resIx = await client.ix.resolveMarket({ signer: kp.publicKey, market: pda, side });
      const sig = await sendTx(client.connection, kp, [computeBudgetIx(400_000), resIx], `keeper resolve ${side.toUpperCase()} ${entry.marketId}`);
      // Confirm on-chain: re-fetch and verify resolved + winning side.
      const after = await client.fetchMarket(pda);
      const won = Number(after.winningSide);
      if (won === 0) throw new Error('resolve tx finalized but market still unresolved on-chain');
      const wonSide = won === 1 ? 'yes' : 'no';
      if (wonSide !== side) log(`  WARNING resolved side ${wonSide} != decided side ${side}`);
      entry.status = 'resolved';
      entry.resolution = {
        price: p.price, priceRaw: p.priceRaw.toString(), conf: p.conf,
        exponent: p.exponent, publishTime: p.publishTime, ageSeconds: p.ageSeconds,
        verificationLevel: p.verificationLevel, feedAccount: feed.account,
        side, winningSide: won, tx: sig, resolvedAt: new Date().toISOString(),
        solscan: `https://solscan.io/tx/${sig}?cluster=devnet`,
      };
      changed = true;
      log(`  RESOLVED ${side.toUpperCase()} tx ${sig} https://solscan.io/tx/${sig}?cluster=devnet`);
    } catch (e) {
      log(`  RESOLVE FAILED: ${e.message} — will retry next tick (market still unresolved)`);
    }
  }
  if (changed) saveRegistry(reg);
}

async function main() {
  if (!fs.existsSync(KEYPAIR_PATH)) throw new Error(`keeper keypair not found: ${KEYPAIR_PATH}`);
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR_PATH, 'utf8'))));
  const conn = new Connection(RPC, 'confirmed');
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  log(`keeper started | wallet ${kp.publicKey.toBase58()} | SOL ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL} | registry ${REGISTRY_PATH} | poll ${POLL_MS / 1000}s | mode ${ONCE ? 'once' : 'daemon'} | DEVNET ONLY`);
  if (ONCE) {
    await tick(client, kp);
    log('keeper --once done');
    return;
  }
  for (;;) {
    try { await tick(client, kp); }
    catch (e) { log(`tick error: ${e.message}`); }
    await sleep(POLL_MS);
  }
}

main().catch((e) => { console.error('KEEPER FAILED:', e.message); process.exit(1); });
