/**
 * POST /api/create-market — create a market with the KEEPER keypair.
 *
 * Server-side only: the keeper keypair never leaves the server. Price
 * markets created here are auto-resolvable by the keeper (it holds the
 * creator key = market.authority, the only key that can resolveMarket).
 *
 * Body:
 *   { type: "price", feed: "SOL/USD"|"BTC/USD"|"ETH/USD", strike: number,
 *     direction: "above"|"below", durationSecs: 360|3600, depositUsdc?: number,
 *     name?: string, initialPriceBps?: number }
 *   { type: "binary", name: string, durationSecs, depositUsdc?,
 *     initialPriceBps?: number }
 *
 * Duration must be STRICTLY > 300 s on-chain (end_ts > now + 300), so the
 * minimum accepted here is 360 s. Binary markets have no Pyth rule: they are
 * keeper-created but NOT auto-resolvable — the UI labels them manual-resolve.
 *
 * Sends with sendRawTransaction + getSignatureStatuses polling (HTTP-only);
 * the SDK's sendAndConfirm uses websockets, which are broken through the
 * egress proxy. Appends the market to the keeper registry
 * (../keeper/markets.json) and returns { marketPda, marketId, endTs, tx }.
 */
import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient, randomU48 } from "@pm-amm/sdk";
import { PROGRAM_ID, PYTH_FEEDS, RPC_URL, USDC_MINT } from "@/lib/constants";
import { loadKeeperKeypair } from "@/lib/keeper-key";
import { appendRegistryEntry, type RegistryEntry } from "@/lib/registry";
import { computeBudgetIx, ensureAtaIx, sendTx } from "@/lib/send-robust";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIN_DURATION_SECS = 360; // on-chain rule is end_ts > now + 300 (strict); 360 gives clock-skew margin
const MAX_DURATION_SECS = 7 * 24 * 3600;
const MIN_DEPOSIT_USDC = 1;
const MAX_DEPOSIT_USDC = 1000;
const PRICE_FEEDS = ["SOL/USD", "BTC/USD", "ETH/USD"] as const;

function durationLabel(secs: number): string {
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  if (secs < 86400) return `${secs / 3600}h`;
  return `${secs / 86400}d`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const type = body?.type;
    if (type !== "price" && type !== "binary") {
      return NextResponse.json({ error: 'type must be "price" or "binary"' }, { status: 400 });
    }

    const durationSecs = Number(body?.durationSecs);
    if (!Number.isFinite(durationSecs) || durationSecs < MIN_DURATION_SECS || durationSecs > MAX_DURATION_SECS) {
      return NextResponse.json(
        { error: `durationSecs must be between ${MIN_DURATION_SECS} and ${MAX_DURATION_SECS}` },
        { status: 400 },
      );
    }
    const depositUsdc = body?.depositUsdc === undefined ? 10 : Number(body.depositUsdc);
    if (!Number.isFinite(depositUsdc) || depositUsdc < MIN_DEPOSIT_USDC || depositUsdc > MAX_DEPOSIT_USDC) {
      return NextResponse.json(
        { error: `depositUsdc must be between ${MIN_DEPOSIT_USDC} and ${MAX_DEPOSIT_USDC}` },
        { status: 400 },
      );
    }
    const initialPriceBps =
      body?.initialPriceBps === undefined ? 5000 : Number(body.initialPriceBps);
    if (!Number.isFinite(initialPriceBps) || initialPriceBps < 100 || initialPriceBps > 9900) {
      return NextResponse.json({ error: "initialPriceBps must be between 100 and 9900" }, { status: 400 });
    }

    let name: string;
    let feed: string | null = null;
    let strike: number | null = null;
    let direction: "above" | "below" | null = null;

    if (type === "price") {
      if (!PRICE_FEEDS.includes(body?.feed)) {
        return NextResponse.json({ error: `feed must be one of ${PRICE_FEEDS.join(", ")}` }, { status: 400 });
      }
      feed = body.feed as string;
      strike = Number(body?.strike);
      if (!Number.isFinite(strike) || strike <= 0 || strike > 10_000_000) {
        return NextResponse.json({ error: "strike must be a positive USD price" }, { status: 400 });
      }
      if (body?.direction !== "above" && body?.direction !== "below") {
        return NextResponse.json({ error: 'direction must be "above" or "below"' }, { status: 400 });
      }
      direction = body.direction;
      const given = typeof body?.name === "string" ? body.name.trim() : "";
      name =
        given ||
        `${feed} ${direction === "above" ? "above" : "below"} $${strike} (${durationLabel(durationSecs)})`;
    } else {
      if (typeof body?.name !== "string" || body.name.trim().length === 0) {
        return NextResponse.json({ error: "name is required for binary markets" }, { status: 400 });
      }
      name = body.name.trim();
    }
    if (Buffer.byteLength(name, "utf8") < 1 || Buffer.byteLength(name, "utf8") > 64) {
      return NextResponse.json({ error: "name must be 1–64 bytes" }, { status: 400 });
    }

    const keeper = loadKeeperKeypair();
    const conn = new Connection(RPC_URL, "confirmed");
    const provider = new AnchorProvider(conn, new Wallet(keeper), { commitment: "confirmed" });
    const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

    const marketId = randomU48();
    const market = client.marketPda(marketId);
    const endTs = Math.floor(Date.now() / 1000) + durationSecs;

    const ixs = [computeBudgetIx(1_400_000)];
    ixs.push(
      await client.ix.initializeMarket({
        authority: keeper.publicKey,
        marketId,
        endTs,
        name,
        initialPriceBps,
        collateralMint: USDC_MINT,
      }),
    );
    // Keeper's mUSDC ATA must exist before depositLiquidity spends from it.
    const { ix: ataIx } = await ensureAtaIx(conn, keeper, USDC_MINT, keeper.publicKey);
    if (ataIx) ixs.push(ataIx);
    ixs.push(
      await client.ix.depositLiquidity({
        signer: keeper.publicKey,
        market,
        amount: Math.round(depositUsdc * 1_000_000),
        collateralMint: USDC_MINT,
      }),
    );

    const signature = await sendTx(conn, keeper, ixs, `create ${type} market ${marketId}`);

    const entry: RegistryEntry = {
      marketPda: market.toBase58(),
      marketId,
      name,
      type,
      feed,
      strike,
      direction,
      endTs,
      createTx: signature,
      creator: keeper.publicKey.toBase58(),
      autoResolve: type === "price",
      createdAt: Math.floor(Date.now() / 1000),
    };
    appendRegistryEntry(entry);

    return NextResponse.json({
      marketPda: market.toBase58(),
      marketId,
      name,
      type,
      feed,
      strike,
      direction,
      endTs,
      tx: signature,
      autoResolve: entry.autoResolve,
      creator: keeper.publicKey.toBase58(),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
