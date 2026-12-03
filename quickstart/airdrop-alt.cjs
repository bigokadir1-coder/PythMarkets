const { Connection, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const RPCS = [
  "https://solana-devnet.public.blastapi.io",
  "https://rpc.ankr.com/solana_devnet",
  "https://solana-devnet.g.alchemy.com/v2/demo",
];
(async () => {
  const owner = new PublicKey("6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh");
  for (const url of RPCS) {
    try {
      const conn = new Connection(url, "confirmed");
      console.log("trying", url);
      const sig = await conn.requestAirdrop(owner, 1 * LAMPORTS_PER_SOL);
      console.log("  sig:", sig);
      await conn.confirmTransaction(sig, "confirmed");
      console.log("  CONFIRMED balance:", (await conn.getBalance(owner)) / LAMPORTS_PER_SOL, "SOL");
      process.exit(0);
    } catch (e) {
      console.log("  failed:", e.message.split("\n")[0].slice(0, 200));
    }
  }
  console.log("no alt RPC airdrop worked");
  process.exit(1);
})();
