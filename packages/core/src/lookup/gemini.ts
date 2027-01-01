import { z } from "zod";
import { LookupResultSchema } from "../schemas";
import type { LookupResult } from "../types";
import { LookupError } from "./errors";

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
  ],
} as const;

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
    '- ipa: IPA for words, null otherwise. partOfSpeech: e.g. "verb", null for sentences. audioUrl: null.',
  ].join("\n");
}

const GeminiEnvelope = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) }))
    .min(1),
});

/** A slow Gemini answer falls back instead of leaving the popup loading for minutes. */
export const GEMINI_TIMEOUT_MS = 12_000;

export async function geminiLookup(input: LookupInput, apiKey: string, fetchFn: typeof fetch): Promise<LookupResult> {
  let res: Response;
  try {
    res = await fetchFn(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: buildPrompt(input) }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA, temperature: 0.2 },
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

  try {
    const envelope = GeminiEnvelope.parse(await res.json());
    const text = envelope.candidates[0]?.content.parts.map((p) => p.text ?? "").join("") ?? "";
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) throw new Error("not an object");
    return LookupResultSchema.parse({ ...parsed, source: "gemini" });
  } catch {
    throw new LookupError("bad-response", "Gemini returned an unexpected response");
  }
}
