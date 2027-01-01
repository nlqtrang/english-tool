import { z } from "zod";
import { classifyKind, normalizeText } from "../text";
import type { LookupResult } from "../types";
import { LookupError } from "./errors";
import type { LookupInput } from "./gemini";

// Unofficial Google Translate endpoint returns [[["translated","source",...], ...], ...].
const TranslateSchema = z.array(z.unknown()).min(1);
const SegmentSchema = z.array(z.unknown()).min(1);

const DictionarySchema = z
  .array(
    z.object({
      phonetic: z.string().optional(),
      phonetics: z.array(z.object({ text: z.string().optional(), audio: z.string().optional() })).optional(),
      meanings: z.array(
        z.object({
          partOfSpeech: z.string(),
          definitions: z.array(z.object({ definition: z.string() })).min(1),
        }),
      ),
    }),
  )
  .min(1);

const FALLBACK_TIMEOUT_MS = 6_000;

async function translateVi(text: string, fetchFn: typeof fetch): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(text)}`;
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS) });
    if (!res.ok) return null;
    const top = TranslateSchema.parse(await res.json());
    const segments = z.array(SegmentSchema).parse(top[0]);
    const joined = segments.map((seg) => (typeof seg[0] === "string" ? seg[0] : "")).join("").trim();
    return joined || null;
  } catch {
    return null;
  }
}

interface DictEntry {
  partOfSpeech: string | null;
  definition: string;
  ipa: string | null;
  audioUrl: string | null;
}

async function dictionary(word: string, fetchFn: typeof fetch): Promise<DictEntry | null> {
  try {
    const res = await fetchFn(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const [first] = DictionarySchema.parse(await res.json());
    if (!first) return null;
    const meaning = first.meanings[0];
    const phonetics = first.phonetics ?? [];
    return {
      partOfSpeech: meaning?.partOfSpeech ?? null,
      definition: meaning?.definitions[0]?.definition ?? "",
      ipa: first.phonetic ?? phonetics.find((p) => p.text)?.text ?? null,
      audioUrl: phonetics.find((p) => p.audio)?.audio ?? null,
    };
  } catch {
    return null;
  }
}

/** Basic lookup without Gemini: Vietnamese translation (+ dictionary data for single words). */
export async function fallbackLookup(input: LookupInput, fetchFn: typeof fetch): Promise<LookupResult> {
  const text = normalizeText(input.text);
  const kind = classifyKind(text);
  const [vi, dict] = await Promise.all([
    translateVi(text, fetchFn),
    kind === "word" ? dictionary(text.toLowerCase(), fetchFn) : Promise.resolve(null),
  ]);
  if (vi === null && dict === null) throw new LookupError("offline", "Fallback lookup failed");
  const meaningVi = vi ?? "";
  const definition = dict?.definition ?? "";
  return {
    kind,
    headword: kind === "word" ? text.toLowerCase() : text,
    partOfSpeech: dict?.partOfSpeech ?? null,
    ipa: dict?.ipa ?? null,
    audioUrl: dict?.audioUrl ?? null,
    register: "unclassified",
    meaningVi,
    definitionEn: definition,
    contextSenseKey: "",
    contextMeaningVi: meaningVi,
    contextDefinitionEn: definition,
    senses: [],
    examples: [],
    source: "fallback",
  };
}
