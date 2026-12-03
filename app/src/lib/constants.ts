import { PublicKey } from "@solana/web3.js";

/** Devnet-only constants. Same program ID on mainnet — never point this app there. */
export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ??
    "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);
export const USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_USDC_MINT ??
    "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ", // devnet mock USDC (mUSDC), 6dp
);
export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const REFERENCE_APP = "https://pm-amm-devnet.vercel.app";

/** Pyth Solana Receiver (owns every PriceUpdateV2 account). Same on mainnet + devnet. */
export const PYTH_RECEIVER_PROGRAM = new PublicKey(
  "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ",
);

/**
 * Pyth price feeds. `id` is the universal 32-byte feed ID (hex, no 0x).
 * `account` is the PriceUpdateV2 account on devnet (= same address on mainnet).
 * Verified live on devnet 2026-12-03 — see PHASE1.md §3.
 */
export interface PythFeed {
  symbol: string;
  id: string;
  account: PublicKey;
}

export const PYTH_FEEDS: Record<string, PythFeed> = {
  "SOL/USD": {
    symbol: "SOL/USD",
    id: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    // Sponsored push account, verified live 2026-12-03 ~05:58 WIB:
    // $71.316, publish age 106 s, verification level 1. Matches the
    // published 7UVimf...jLiE address. Backup fresh account:
    // 6bWEn5B8eJCRAek5acd3R7d4Sx3e7JWvt84srqqfYgt ($71.351, age 131 s).
    account: new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"),
  },
  "BTC/USD": {
    symbol: "BTC/USD",
    id: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    // Verified live 2026-12-03 ~05:58 WIB: $59,154.83, publish age 84 s,
    // verification level 1. Backup fresh account:
    // 4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo ($59,128.99, age 115 s).
    account: new PublicKey("3YS63W2VRk5WhNfjmDd2j1bzPCVcBTXWJs5AFvcN1G4N"),
  },
  "ETH/USD": {
    symbol: "ETH/USD",
    id: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
    // Verified live 2026-12-03 ~05:58 WIB: $1,657.06, publish age 169 s,
    // verification level 1. Backup fresh account:
    // 4Ruku1Seg5iaUQT9pQmbfR9RB1r4iYWmiZhrh9A2idwo ($1,657.74, age 224 s).
    account: new PublicKey("42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC"),
  },
  "USDC/USD": {
    symbol: "USDC/USD",
    id: "eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a",
    account: new PublicKey("Dpw1EAVrSB1ibxiDQyTAW6Zip3J4Btk2x4SgApQCeFbX"),
  },
};

/** pm-AMM market constraints (enforced on-chain). */
export const MIN_MARKET_DURATION_SECS = 300;
export const MIN_VAULT_COMMIT_SECS = 60;
export const SWAP_FEE_BPS = 200; // 2% on the USDC leg; YES<->NO free
export const DAO_ADDRESS = "4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph";

export function solscanTxUrl(sig: string): string {
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}
export function solscanAccountUrl(addr: string): string {
  return `https://solscan.io/account/${addr}?cluster=devnet`;
}
