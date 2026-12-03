/**
 * GET /api/registry — read the keeper market registry, merged with live
 * on-chain market state (one batched RPC read for all markets).
 *
 *   GET /api/registry               → all entries
 *   GET /api/registry?marketId=123  → the entry with that market id (404 if absent)
 *
 * POST /api/registry — record a market created OUTSIDE this API route (e.g.
 * by a user's burner wallet from the creation form). The entry is verified
 * on-chain first: the market account must exist and its authority must equal
 * the claimed creator. Such markets are manual-resolve (autoResolve: false).
 *
 * Body: { marketPda, marketId, name, type: "price"|"binary", feed?, strike?,
 *         direction?, endTs, createTx, creator }
 */
import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { PROGRAM_ID, RPC_URL, USDC_MINT } from "@/lib/constants";
import {
  appendRegistryEntry,
  loadRegistry,
  type RegistryEntry,
} from "@/lib/registry";
import { fetchMarkets } from "@/lib/pm-amm-helpers";
import { loadKeeperKeypair } from "@/lib/keeper-key";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface RegistryEntryWithChain extends RegistryEntry {
  onchain: {
    resolved: boolean;
    winningSide: number;
    authority: string;
    endTs: number;
  } | null;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const marketIdParam = url.searchParams.get("marketId");
    let entries = loadRegistry();
    if (marketIdParam !== null) {
      const wanted = Number(marketIdParam);
      entries = entries.filter((e) => e.marketId === wanted);
      if (entries.length === 0) {
        return NextResponse.json({ error: `market ${marketIdParam} not in registry` }, { status: 404 });
      }
    }

    // One batched RPC call for every market's live state.
    let states: (import("@pm-amm/sdk").MarketAccount | null)[] = [];
    if (entries.length > 0) {
      try {
        const conn = new Connection(RPC_URL, "confirmed");
        const readOnly = PmAmmClient.readOnly(conn, PROGRAM_ID, USDC_MINT);
        states = await fetchMarkets(
          readOnly,
          entries.map((e) => new PublicKey(e.marketPda)),
        );
      } catch {
        states = entries.map(() => null);
      }
    }

    // Derive fields the entry itself may not record: creator == on-chain
    // authority, and autoResolve == keeper holds that key + price rule.
    let keeperPubkey: string | null = null;
    try {
      keeperPubkey = loadKeeperKeypair().publicKey.toBase58();
    } catch {
      keeperPubkey = null;
    }

    const out: RegistryEntryWithChain[] = entries.map((e, i) => {
      const m = states[i];
      const onchain = m
        ? {
            resolved: m.resolved,
            winningSide: m.winningSide,
            authority: m.authority.toBase58(),
            endTs: m.endTs.toNumber(),
          }
        : null;
      return {
        ...e,
        creator: e.creator || onchain?.authority || "",
        autoResolve:
          e.autoResolve !== null
            ? e.autoResolve
            : e.type === "price" && keeperPubkey !== null && onchain?.authority === keeperPubkey,
        // The keeper records its resolution as a nested `resolution` object
        // ({ price, tx, side, ... }); surface it under the flat field names
        // the transparency panel reads.
        resolveTx:
          e.resolveTx ?? (e as { resolution?: { tx?: string } }).resolution?.tx ?? null,
        resolvedSide:
          e.resolvedSide ??
          (e as { resolution?: { side?: "yes" | "no" } }).resolution?.side ??
          null,
        resolvePrice:
          e.resolvePrice ?? (e as { resolution?: { price?: number } }).resolution?.price ?? null,
        resolvePriceTs:
          e.resolvePriceTs ??
          (e as { resolution?: { publishTime?: number } }).resolution?.publishTime ??
          null,
        onchain,
      };
    });
    return NextResponse.json({ markets: out });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const marketPda = String(body?.marketPda ?? "");
    const marketId = Number(body?.marketId);
    const name = String(body?.name ?? "").trim();
    const creator = String(body?.creator ?? "");
    const endTs = Number(body?.endTs);
    const createTx = String(body?.createTx ?? "");
    if (!marketPda || !Number.isFinite(marketId) || !name || !creator || !Number.isFinite(endTs)) {
      return NextResponse.json(
        { error: "marketPda, marketId, name, creator and endTs are required" },
        { status: 400 },
      );
    }
    const type = body?.type === "binary" ? "binary" : "price";
    // Verify on-chain: market exists and authority == claimed creator.
    const conn = new Connection(RPC_URL, "confirmed");
    const readOnly = PmAmmClient.readOnly(conn, PROGRAM_ID, USDC_MINT);
    const m = await readOnly.fetchMarket(new PublicKey(marketPda));
    if (!m) return NextResponse.json({ error: "market account not found on-chain" }, { status: 400 });
    if (m.authority.toBase58() !== creator) {
      return NextResponse.json({ error: "creator does not match on-chain market authority" }, { status: 400 });
    }
    const entry: RegistryEntry = {
      marketPda,
      marketId,
      name,
      type,
      feed: typeof body?.feed === "string" ? body.feed : null,
      strike: Number.isFinite(Number(body?.strike)) ? Number(body.strike) : null,
      direction: body?.direction === "above" || body?.direction === "below" ? body.direction : null,
      endTs,
      createTx,
      creator,
      autoResolve: false, // burner-created: the keeper does not hold this key
      createdAt: Math.floor(Date.now() / 1000),
    };
    appendRegistryEntry(entry);
    return NextResponse.json({ ok: true, market: entry });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
