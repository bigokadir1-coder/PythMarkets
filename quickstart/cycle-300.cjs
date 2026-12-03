// Full 300 s market cycle — mechanics test on devnet (Phase 2 step 2).
// create (300 s) -> buy YES -> wait past endTs -> resolveMarket("yes") -> claimWinnings
// Prints every signature + market PDA + final balances. Never prints secrets.
const fs = require("fs");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const { i80f48ToNumber, priceFromReserves, estimateSwapOutput } = require("@pm-amm/sdk/math");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const WALLET_FILE = "./devnet-wallet.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const conn = new Connection(RPC, "confirmed");
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(WALLET_FILE, "utf8"))));
  console.log(`wallet  ${kp.publicKey.toBase58()}`);
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

  // 1. create a 300 s market, 10 mUSDC deposit
  const { marketId, marketPda } = await client.send.createMarket({
    name: `Cycle300 ${new Date().toISOString().slice(0, 16)}`,
    durationSecs: 300,
    initialPriceBps: 5000,
    depositUsdc: 10,
  });
  const market = new PublicKey(marketPda);
  console.log(`market  ${marketPda} (id ${marketId})`);
  console.log(`link    https://pm-amm-devnet.vercel.app/market/${marketId}`);
  console.log(`explorer https://solscan.io/account/${marketPda}?cluster=devnet`);

  // 2. buy YES with 2 mUSDC
  let m = await client.fetchMarket(market);
  const before = marketState(m);
  const amountIn = 2_000_000;
  const { output } = estimateSwapOutput(before.x, before.y, before.lEff, amountIn * 0.98, "yes");
  const minOut = Math.floor(output * 0.99);
  const buySig = await client.send.swap(market, "usdcToYes", amountIn, minOut);
  console.log(`buy YES tx ${buySig} https://solscan.io/tx/${buySig}?cluster=devnet`);
  await sleep(2000);
  m = await client.fetchMarket(market);
  const yesBal = await conn.getTokenAccountBalance(
    getAssociatedTokenAddressSync(client.yesMint(market), kp.publicKey),
  );
  console.log(`bought  ${yesBal.value.uiAmountString} YES; YES now ${(marketState(m).price * 100).toFixed(2)}%`);

  // 3. wait past endTs (+10 s buffer), polling every 15 s
  const endTs = m.endTs.toNumber();
  while (Math.floor(Date.now() / 1000) < endTs + 10) {
    const left = endTs + 10 - Math.floor(Date.now() / 1000);
    console.log(`waiting for endTs... ${left}s left`);
    await sleep(15000);
  }

  // 4. resolve YES (we hold YES — mechanics test; real keeper resolves by Pyth rule)
  const resolveSig = await client.send.resolveMarket(market, "yes");
  console.log(`resolve YES tx ${resolveSig} https://solscan.io/tx/${resolveSig}?cluster=devnet`);

  // 5. claim winnings: 1 mUSDC per YES token
  const claimSig = await client.send.claimWinnings(market);
  console.log(`claim tx ${claimSig} https://solscan.io/tx/${claimSig}?cluster=devnet`);
  await sleep(2000);
  m = await client.fetchMarket(market);
  const usdcAta = getAssociatedTokenAddressSync(USDC_MINT, kp.publicKey);
  const usdc = await conn.getTokenAccountBalance(usdcAta);
  const yesAfter = await conn.getTokenAccountBalance(
    getAssociatedTokenAddressSync(client.yesMint(market), kp.publicKey),
  );
  console.log(`final: resolved side=${m.winningSide} (1=YES) | YES balance=${yesAfter.value.uiAmountString} | mUSDC balance=${usdc.value.uiAmountString} | SOL=${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL}`);
  console.log("CYCLE COMPLETE");
}

main().catch((e) => {
  console.error("CYCLE FAILED:", e);
  process.exit(1);
});
