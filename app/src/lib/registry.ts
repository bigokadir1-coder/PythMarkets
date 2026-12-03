/**
 * Keeper market registry — the shared record of markets this app (and the
 * keeper service) created, with the rule the keeper needs to auto-resolve
 * them.
 *
 * File: ../keeper/markets.json (relative to the app dir; override with
 * KEEPER_REGISTRY_PATH). The keeper service owns that directory; this module
 * only ever READS the file and APPENDS / updates entries in it — it never
 * touches any other keeper file.
 *
 * The file may be a bare JSON array OR an object envelope
 * `{ version, markets: [...], updated }` (the keeper service's shape).
 * Appends PRESERVE whichever shape is already there, and preserve every
 * extra field on existing entries (feedId, buyTx, pythAtCreation, …) — this
 * module only normalizes the fields the UI needs.
 *
 * SERVER-ONLY: uses node fs/path. Never import from a client component;
 * the browser reads the registry through GET /api/registry instead.
 */
import fs from "fs";
import path from "path";

export type MarketType = "price" | "binary";
export type Direction = "above" | "below";

export interface RegistryEntry {
  marketPda: string;
  marketId: number;
  name: string;
  /** "price" = Pyth-rule market, auto-resolvable by the keeper. "binary" = no rule. */
  type: MarketType;
  /** Pyth feed symbol, e.g. "SOL/USD". null for binary markets. */
  feed: string | null;
  /** USD strike, e.g. 75 means "SOL > $75". null for binary markets. */
  strike: number | null;
  direction: Direction | null;
  /** Absolute expiry, unix seconds (== on-chain market endTs). */
  endTs: number;
  /** Signature of the createMarket tx (keeper entries may call it `createdTx`). */
  createTx: string;
  /** Creator pubkey == market authority (the only key that can resolve). */
  creator: string;
  /** True when the keeper holds the creator key AND a price rule exists.
   *  null = not recorded; the GET route derives it from on-chain authority. */
  autoResolve: boolean | null;
  createdAt: number | string; // unix seconds, or the keeper's ISO string
  /** Filled in by the keeper when it resolves the market. */
  resolveTx?: string | null;
  resolvedSide?: "yes" | "no" | null;
  /** Pyth price the keeper read at resolution time. */
  resolvePrice?: number | null;
  resolvePriceTs?: number | null;
  /** Creator's 50% share of the 2% swap fee, in mUSDC, if the keeper tracks it. */
  creatorFeeEarned?: number | null;
  /** Any extra fields the keeper service stores (preserved verbatim). */
  [key: string]: unknown;
}

export function registryPath(): string {
  const env = process.env.KEEPER_REGISTRY_PATH;
  if (env) return path.resolve(env);
  return path.resolve(process.cwd(), "../keeper/markets.json");
}

/** Normalize one raw entry into the canonical shape (extra fields kept). */
function normalize(raw: unknown): RegistryEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.marketPda !== "string" || typeof r.marketId !== "number") return null;
  const type: MarketType =
    r.type === "binary" ? "binary" : r.type === "price" ? "price" : r.feed ? "price" : "binary";
  return {
    ...r,
    marketPda: r.marketPda,
    marketId: r.marketId,
    name: typeof r.name === "string" && r.name ? r.name : `Market #${r.marketId}`,
    type,
    feed: typeof r.feed === "string" ? r.feed : null,
    strike: typeof r.strike === "number" ? r.strike : null,
    direction: r.direction === "above" || r.direction === "below" ? r.direction : null,
    endTs: typeof r.endTs === "number" ? r.endTs : 0,
    createTx:
      typeof r.createTx === "string"
        ? r.createTx
        : typeof r.createdTx === "string"
          ? r.createdTx
          : "",
    creator: typeof r.creator === "string" ? r.creator : "",
    autoResolve: typeof r.autoResolve === "boolean" ? r.autoResolve : null,
    createdAt:
      typeof r.createdAt === "number" || typeof r.createdAt === "string"
        ? r.createdAt
        : Math.floor(Date.now() / 1000),
  };
}

interface RegistryDoc {
  /** The outer object when the file is an envelope, else null (bare array). */
  envelope: Record<string, unknown> | null;
  entries: RegistryEntry[];
}

function readRegistryDoc(): RegistryDoc {
  const file = registryPath();
  try {
    if (!fs.existsSync(file)) return { envelope: null, entries: [] };
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const arr = Array.isArray(raw) ? raw : (raw as Record<string, unknown>).markets;
    if (!Array.isArray(arr)) return { envelope: null, entries: [] };
    return {
      envelope: Array.isArray(raw) ? null : (raw as Record<string, unknown>),
      entries: arr
        .map(normalize)
        .filter((e): e is RegistryEntry => e !== null),
    };
  } catch {
    return { envelope: null, entries: [] };
  }
}

/** Read the registry. Missing file / bad JSON → empty list (never throws). */
export function loadRegistry(): RegistryEntry[] {
  return readRegistryDoc().entries;
}

/**
 * Append a market (or replace the entry with the same PDA). Atomic write:
 * write temp file in the same directory, then rename — so a concurrent
 * keeper tick never sees a half-written registry. The file's existing shape
 * (bare array vs { version, markets, updated } envelope) is preserved.
 */
export function appendRegistryEntry(entry: RegistryEntry): RegistryEntry[] {
  const file = registryPath();
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const { envelope, entries } = readRegistryDoc();
  const idx = entries.findIndex((e) => e.marketPda === entry.marketPda);
  if (idx >= 0) entries[idx] = { ...entries[idx], ...entry };
  else entries.push(entry);
  const doc =
    envelope !== null
      ? { ...envelope, markets: entries, updated: new Date().toISOString() }
      : entries;
  const tmp = `${file}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
  return entries;
}
