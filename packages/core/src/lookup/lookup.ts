import type { KeyValueStore } from "../kv";
import { z } from "zod";
import { LookupResultSchema } from "../schemas";
import { djb2, normalizeText } from "../text";
import type { LookupResult } from "../types";
import { isLookupError } from "./errors";
import { fallbackLookup } from "./fallback";
import { geminiLookup, type LookupInput } from "./gemini";

export interface LookupDeps {
  fetchFn: typeof fetch;
  getApiKey: () => Promise<string | null>;
  cache: KeyValueStore;
}

const CACHE_PREFIX = "lookup-cache:";
const CACHE_INDEX = `${CACHE_PREFIX}index`;
const CACHE_MAX = 500;

export function cacheKey(text: string, context: string): string {
  return `${normalizeText(text).toLowerCase()}|${djb2(normalizeText(context))}`;
}

/** Cache entries are written as `{ v: 2, result }`; bare results are pre-Plan-3 entries. */
const CacheEnvelopeSchema = z.object({ v: z.literal(2), result: LookupResultSchema });

async function cachePut(cache: KeyValueStore, key: string, value: LookupResult): Promise<void> {
  const index = (await cache.get<string[]>(CACHE_INDEX)) ?? [];
  const next = index.filter((k) => k !== key);
  next.push(key);
  while (next.length > CACHE_MAX) {
    const old = next.shift();
    if (old !== undefined) await cache.remove(CACHE_PREFIX + old);
  }
  await cache.set(CACHE_PREFIX + key, { v: 2, result: value });
  await cache.set(CACHE_INDEX, next);
}

/**
 * Cache → Gemini (when a key exists) → fallback. Only Gemini results are cached,
 * so fallback results get upgraded once Gemini is reachable again.
 * A versioned entry is served as-is (never refetched for missing extras). A bare
 * pre-Plan-3 word/phrase entry is refetched once when a key exists (then rewritten
 * as a versioned entry); without a key, or if Gemini fails, the old value is served.
 * Anything that fails validation is a miss.
 */
export async function lookup(input: LookupInput, deps: LookupDeps): Promise<LookupResult> {
  const key = cacheKey(input.text, input.context);
  const raw = await deps.cache.get<unknown>(CACHE_PREFIX + key);
  const envelope = CacheEnvelopeSchema.safeParse(raw);
  if (envelope.success) return envelope.data.result;
  const bare = LookupResultSchema.safeParse(raw);
  const old = bare.success ? bare.data : null;
  if (old && old.kind === "sentence") return old;

  const apiKey = await deps.getApiKey();
  if (apiKey) {
    try {
      const result = await geminiLookup(input, apiKey, deps.fetchFn);
      await cachePut(deps.cache, key, result);
      return result;
    } catch (e) {
      if (!isLookupError(e)) throw e;
      // invalid-key / quota / offline / bad-response → the old cached value, else the fallback
    }
  }
  return old ?? fallbackLookup(input, deps.fetchFn);
}
