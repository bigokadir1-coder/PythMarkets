import type { Connection, PublicKey } from "@solana/web3.js";
import { PYTH_RECEIVER_PROGRAM } from "./constants";

/**
 * Minimal Pyth PriceUpdateV2 reader (push-oracle model, post Aug-2026 cutover).
 * No Hermes, no API key: read the sponsored feed account straight from devnet.
 *
 * Layout (official Solana docs, "Read the trade code"):
 *   [0..8)    Anchor discriminator, hex 22f123639d7ef4cd
 *   [8..40)   write_authority pubkey
 *   [40]      verification level (1 = Full, all guardian signatures)
 *   [41..)    PriceFeedMessage: feed_id[32], price i64, conf u64,
 *             exponent i32, publish_time i64, prev_price, prev_conf,
 *             prev_publish_time, ema_price, ema_conf
 * The classic v1 oracle program (FsJ3A3u2vn5cTVofAjvy6y5N5jJAznbvX7gYrQz6QZg)
 * is NOT deployed on devnet anymore — do not use @pythnetwork/client here.
 */

const PRICE_UPDATE_V2_DISC = "22f123639d7ef4cd";

export interface PythPrice {
  feedId: string;
  price: number; // human USD, i.e. raw * 10^exponent
  priceRaw: bigint;
  conf: number; // human USD
  exponent: number;
  publishTime: number; // unix seconds
  ageSeconds: number;
  verificationLevel: number;
}

export function decodePriceUpdateV2(data: Buffer, expectedFeedId?: string): PythPrice {
  if (data.length < 101) throw new Error(`PriceUpdateV2 too short: ${data.length} bytes`);
  if (data.subarray(0, 8).toString("hex") !== PRICE_UPDATE_V2_DISC) {
    throw new Error("not a PriceUpdateV2 account");
  }
  const verificationLevel = data[40];
  const feedId = data.subarray(41, 73).toString("hex");
  if (expectedFeedId && feedId !== expectedFeedId.toLowerCase()) {
    throw new Error(`feed mismatch: account holds ${feedId}, expected ${expectedFeedId}`);
  }
  const priceRaw = data.readBigInt64LE(73);
  const confRaw = data.readBigUInt64LE(81);
  const exponent = data.readInt32LE(89);
  // A garbage exponent (e.g. a test account with expo ~1e9) would make the
  // scale computation blow up — Pyth exponents are small and negative.
  if (exponent > 0 || exponent < -18) {
    throw new Error(`implausible Pyth exponent ${exponent} — not a live feed account`);
  }
  const publishTime = Number(data.readBigInt64LE(93));
  const scale = 10 ** exponent;
  return {
    feedId,
    price: Number(priceRaw) * scale,
    priceRaw,
    conf: Number(confRaw) * scale,
    exponent,
    publishTime,
    ageSeconds: Math.floor(Date.now() / 1000) - publishTime,
    verificationLevel,
  };
}

export interface ReadPriceOpts {
  feedId: string;
  maxAgeSeconds?: number; // default 120 — push feeds heartbeat ~60s
  maxConfidenceBps?: number; // default 50 = 0.5% of price
}

/** Read + validate a Pyth push-feed account. Throws on stale / wide-conf / wrong feed. */
export async function readPythPrice(
  connection: Connection,
  feedAccount: PublicKey,
  opts: ReadPriceOpts,
): Promise<PythPrice> {
  const { feedId, maxAgeSeconds = 120, maxConfidenceBps = 50 } = opts;
  const info = await connection.getAccountInfo(feedAccount, "confirmed");
  if (!info) throw new Error(`no price feed account at ${feedAccount.toBase58()}`);
  if (!info.owner.equals(PYTH_RECEIVER_PROGRAM)) {
    throw new Error(`feed account not owned by Pyth receiver program`);
  }
  const p = decodePriceUpdateV2(Buffer.from(info.data), feedId);
  if (p.verificationLevel !== 1) throw new Error("price update only partly verified");
  if (p.ageSeconds > maxAgeSeconds) {
    throw new Error(`price is ${p.ageSeconds}s old (max ${maxAgeSeconds}s)`);
  }
  if (p.price <= 0 || (p.conf * 10_000) / p.price > maxConfidenceBps) {
    throw new Error("price confidence interval too wide");
  }
  return p;
}
