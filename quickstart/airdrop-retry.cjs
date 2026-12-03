const { Connection, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
(async () => {
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const owner = new PublicKey("6AJ3t2JueQG23LWSUnFKSBFaXkD39kahm4YCJUSaqxhh");
  for (let i = 1; i <= 3; i++) {
    try {
      console.log(`attempt ${i}: requesting airdrop...`);
      const sig = await conn.requestAirdrop(owner, 1 * LAMPORTS_PER_SOL);
      console.log("airdrop sig:", sig);
      await conn.confirmTransaction(sig, "confirmed");
      console.log("confirmed. balance:", (await conn.getBalance(owner)) / LAMPORTS_PER_SOL, "SOL");
      process.exit(0);
    } catch (e) {
      console.log(`attempt ${i} failed:`, e.message.split("\n")[0]);
      if (i < 3) await new Promise(r => setTimeout(r, 20000));
    }
  }
  console.log("all airdrop attempts failed");
  process.exit(1);
})();
