/**
 * Load the keeper keypair (server-side only — never import from client code,
 * never log the secret).
 *
 * Order:
 *  1. KEEPER_KEYPAIR_PATH — path to a solana-keygen JSON array file
 *     (default for local dev: ../quickstart/devnet-wallet.json, i.e. the
 *     builder wallet that already holds the devnet SOL + mUSDC).
 *  2. KEEPER_SECRET_KEY — base58 secret (legacy, see src/lib/keeper.ts).
 *
 * The file may also contain a bare base58 string instead of a JSON array.
 */
import fs from "fs";
import path from "path";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

function fromFileContents(raw: string): Keypair {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(trimmed) as number[]));
  }
  return Keypair.fromSecretKey(bs58.decode(trimmed));
}

export function loadKeeperKeypair(): Keypair {
  const envPath = process.env.KEEPER_KEYPAIR_PATH;
  const candidates = envPath
    ? [path.resolve(envPath)]
    : [path.resolve(process.cwd(), "../quickstart/devnet-wallet.json")];
  for (const file of candidates) {
    if (fs.existsSync(file)) return fromFileContents(fs.readFileSync(file, "utf8"));
  }
  const secret = process.env.KEEPER_SECRET_KEY;
  if (secret) return Keypair.fromSecretKey(bs58.decode(secret.trim()));
  throw new Error(
    "Keeper keypair not configured: set KEEPER_KEYPAIR_PATH (or KEEPER_SECRET_KEY). " +
      "Local dev default is ../quickstart/devnet-wallet.json.",
  );
}
