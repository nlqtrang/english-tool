import { z } from "zod";
import { LookupExtrasSchema, LookupResultSchema } from "../schemas";
import type { EntryKind, LookupExtras, LookupResult } from "../types";
import { LookupError } from "./errors";
import { EMPTY_EXTRAS, normalizeExtras } from "./extras";

/** `-latest` alias: always the newest Flash-Lite (Google gives 2 weeks' notice before swapping). */
export const GEMINI_MODEL = "gemini-flash-lite-latest";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export interface LookupInput {
  text: string;
  context: string;
}

const REGISTER = { type: "STRING", enum: ["common", "formal", "academic"] };
const STR = { type: "STRING" };
const NULLABLE_STR = { type: "STRING", nullable: true };

const SYNONYM = {
  type: "OBJECT",
  properties: { text: STR, register: REGISTER, meaningVi: STR, definitionEn: STR },
  required: ["text", "register", "meaningVi", "definitionEn"],
};

/** Gemini schema for LookupExtras: wordFamily / prepositions for words, singleVerbs for phrasal verbs. */
const EXTRAS_SCHEMA = {
  type: "OBJECT",
  properties: {
    wordFamily: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { word: STR, partOfSpeech: STR, meaningVi: STR },
        required: ["word", "partOfSpeech", "meaningVi"],
      },
    },
    prepositions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { pattern: STR, meaningVi: STR, example: STR },
        required: ["pattern", "meaningVi", "example"],
      },
    },
    singleVerbs: { type: "ARRAY", items: SYNONYM },
  },
  required: ["wordFamily", "prepositions", "singleVerbs"],
} as const;

/** Gemini OpenAPI-subset schema mirroring LookupResult (minus `source`). */
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["word", "phrase", "sentence"] },
    headword: STR,
    partOfSpeech: NULLABLE_STR,
    ipa: NULLABLE_STR,
    audioUrl: NULLABLE_STR,
    register: REGISTER,
    meaningVi: STR,
    definitionEn: STR,
    contextSenseKey: STR,
    contextMeaningVi: STR,
    contextDefinitionEn: STR,
    senses: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          senseKey: STR,
          label: STR,
          meaningVi: STR,
          definitionEn: STR,
          synonyms: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: { text: STR, register: REGISTER, meaningVi: STR, definitionEn: STR },
              required: ["text", "register", "meaningVi", "definitionEn"],
            },
          },
        },
        required: ["senseKey", "label", "meaningVi", "definitionEn", "synonyms"],
      },
    },
    examples: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { text: STR, register: REGISTER }, required: ["text", "register"] },
    },
    extras: EXTRAS_SCHEMA,
  },
  required: [
    "kind",
    "headword",
    "partOfSpeech",
    "ipa",
    "audioUrl",
    "register",
    "meaningVi",
    "definitionEn",
    "contextSenseKey",
    "contextMeaningVi",
    "contextDefinitionEn",
    "senses",
    "examples",
    "extras",
  ],
} as const;

const EXTRAS_RULES = [
  '- wordFamily: only when kind is "word": 3–8 related words of other parts of speech (noun, verb, adjective, adverb) with word, partOfSpeech and meaningVi. Otherwise [].',
  '- prepositions: only when kind is "word": common dependent-preposition patterns (e.g. "depend on", "interested in") with pattern, meaningVi and a short example sentence. [] if the word has none.',
  "- singleVerbs: only when the phrase is a phrasal verb: 1–4 single-word verbs with a similar meaning, each with text, register, meaningVi and definitionEn. Otherwise [].",
  "- For other phrases (collocations, idioms) and for sentences, all three extras arrays are [].",
];

export function buildPrompt(input: LookupInput): string {
  return [
    "You are an English–Vietnamese vocabulary assistant for a Vietnamese learner.",
    `Selected text: ${JSON.stringify(input.text)}`,
    `Context sentence: ${JSON.stringify(input.context)}`,
    "Return JSON only. Rules:",
    '- kind: "word" for a single word, "phrase" for a multi-word expression, "sentence" for a full sentence.',
    '- headword: the lemma for words (e.g. "establishes" -> "establish"); the cleaned text for phrases/sentences.',
    '- meaningVi: concise Vietnamese meanings (all common senses, separated by "; "). definitionEn: one short English learner\'s-dictionary definition of the main sense.',
    '- senses: group meanings by sense. senseKey: 1–3 lowercase English words naming the sense (e.g. "prove", "set up"); stable for the same sense across contexts.',
    "- contextSenseKey / contextMeaningVi / contextDefinitionEn: the sense used in the context sentence.",
    '- register for the headword, every synonym and every example: "common" = natural in everyday speech; "formal" = less common, formal writing or speech; "academic" = mainly academic papers or exam writing.',
    "- synonyms: 2–5 per sense, each with meaningVi and definitionEn. For phrases/sentences, synonyms are alternative ways to say the same thing.",
    "- examples: 2 short example sentences with different registers.",
    '- ipa: IPA for words, null otherwise. partOfSpeech: e.g. "verb" (exactly "phrasal verb" for a phrasal verb), null for sentences. audioUrl: null.',
    'extras (the "extras" key of the same JSON object):',
    ...EXTRAS_RULES,
  ].join("\n");
}

const GeminiEnvelope = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) }))
    .min(1),
});

/** A slow Gemini answer falls back instead of leaving the popup loading for minutes. */
export const GEMINI_TIMEOUT_MS = 12_000;

/**
 * One structured-output request. Returns the parsed JSON object, or `null` when Gemini
 * answered (2xx) without a usable object: content missing (e.g. blocked), not JSON, or not
 * an object. That answer is definitive for this prompt. Throws LookupError when there is no
 * answer to judge: network or timeout, HTTP errors (quota, rejected key, 5xx, other), or a
 * body that could not be read.
 */
async function requestJson(
  prompt: string,
  responseSchema: object,
  apiKey: string,
  fetchFn: typeof fetch,
): Promise<Record<string, unknown> | null> {
  let res: Response;
  try {
    res = await fetchFn(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema, temperature: 0.2 },
      }),
    });
  } catch {
    throw new LookupError("offline", "Gemini request failed (network or timeout)");
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new LookupError("invalid-key", `Gemini rejected the request (HTTP ${res.status})`);
  }
  if (res.status === 429) throw new LookupError("quota", "Gemini quota exhausted (HTTP 429)");
  if (!res.ok) throw new LookupError("bad-response", `Gemini HTTP ${res.status}`);

  let body: string;
  try {
    body = await res.text();
  } catch {
    throw new LookupError("bad-response", "Gemini returned an unexpected response");
  }
  try {
    const envelope = GeminiEnvelope.parse(JSON.parse(body));
    const text = envelope.candidates[0]?.content.parts.map((p) => p.text ?? "").join("") ?? "";
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    return Object.fromEntries(Object.entries(parsed));
  } catch {
    return null;
  }
}

/** A new empty extras object each time, so no caller shares (and can mutate) one instance. */
function emptyExtras(): LookupExtras {
  return { wordFamily: [], prepositions: [], singleVerbs: [] };
}

export async function geminiLookup(input: LookupInput, apiKey: string, fetchFn: typeof fetch): Promise<LookupResult> {
  const raw = await requestJson(buildPrompt(input), RESPONSE_SCHEMA, apiKey, fetchFn);
  if (raw === null) throw new LookupError("bad-response", "Gemini returned an unexpected response");
  const { extras: rawExtras, ...rest } = raw;
  const base = LookupResultSchema.safeParse({ ...rest, source: "gemini" });
  if (!base.success) throw new LookupError("bad-response", "Gemini returned an unexpected response");
  // extras are validated on their own: a missing or bad block is dropped, never fails the lookup.
  const extras = LookupExtrasSchema.safeParse(rawExtras);
  if (!extras.success) return base.data;
  const normalized = normalizeExtras(extras.data, base.data.kind, base.data.partOfSpeech);
  return { ...base.data, extras: normalized === EMPTY_EXTRAS ? emptyExtras() : normalized };
}

export interface ExtrasInput {
  headword: string;
  kind: EntryKind;
  senseKey: string;
  context: string;
}

function buildExtrasPrompt(input: ExtrasInput): string {
  return [
    "You are an English–Vietnamese vocabulary assistant for a Vietnamese learner.",
    `Entry: ${JSON.stringify(input.headword)} (kind: ${input.kind})`,
    `Sense: ${JSON.stringify(input.senseKey)}`,
    `Context sentence: ${JSON.stringify(input.context)}`,
    "Return JSON only with the three arrays wordFamily, prepositions, singleVerbs. Rules:",
    ...EXTRAS_RULES,
    '- For a phrase, decide yourself whether it is a phrasal verb (verb + particle, e.g. "give up"); if not, return all three arrays empty.',
  ].join("\n");
}

/**
 * Result of the extras call. `bad-answer`: Gemini answered (2xx) but the answer has no usable
 * extras (content missing or blocked, not JSON, or failing validation). Asking again with the
 * same input is not expected to help, so the caller may record it as "fetched, none".
 */
export type ExtrasAnswer = { ok: true; extras: LookupExtras } | { ok: false; reason: "bad-answer" };

/**
 * The small backfill call: extras only, for an existing card. Throws LookupError when there
 * is no answer to judge (offline, quota, invalid-key, or bad-response for HTTP errors such
 * as 5xx and unreadable bodies); those are worth retrying later.
 */
export async function geminiExtras(input: ExtrasInput, apiKey: string, fetchFn: typeof fetch): Promise<ExtrasAnswer> {
  if (input.kind === "sentence") return { ok: true, extras: emptyExtras() };
  const raw = await requestJson(buildExtrasPrompt(input), EXTRAS_SCHEMA, apiKey, fetchFn);
  const extras = LookupExtrasSchema.safeParse(raw);
  if (raw === null || !extras.success) return { ok: false, reason: "bad-answer" };
  // A phrase that is not a phrasal verb comes back with empty singleVerbs, so the phrase case is a plain copy.
  if (input.kind === "word") {
    const normalized = normalizeExtras(extras.data, "word", null);
    return { ok: true, extras: normalized === EMPTY_EXTRAS ? emptyExtras() : normalized };
  }
  return { ok: true, extras: { wordFamily: [], prepositions: [], singleVerbs: extras.data.singleVerbs } };
}
