import { z } from "zod";
import type { Card, CardSet, LookupExtras, LookupResult, Settings } from "./types";

export const RegisterSchema = z.enum(["common", "formal", "academic", "unclassified"]);
export const EntryKindSchema = z.enum(["word", "phrase", "sentence"]);

export const SynonymSchema = z.object({
  text: z.string(),
  register: RegisterSchema,
  meaningVi: z.string(),
  definitionEn: z.string(),
});

const SenseGroupSchema = z.object({
  senseKey: z.string(),
  label: z.string(),
  meaningVi: z.string(),
  definitionEn: z.string(),
  synonyms: z.array(SynonymSchema),
});

const ExampleSchema = z.object({ text: z.string(), register: RegisterSchema });

export const WordFamilyItemSchema = z.object({
  word: z.string(),
  partOfSpeech: z.string(),
  meaningVi: z.string(),
});

export const PrepositionPatternSchema = z.object({
  pattern: z.string(),
  meaningVi: z.string(),
  example: z.string(),
});

export const LookupExtrasSchema: z.ZodType<LookupExtras> = z.object({
  wordFamily: z.array(WordFamilyItemSchema),
  prepositions: z.array(PrepositionPatternSchema),
  singleVerbs: z.array(SynonymSchema),
});

export const LookupResultSchema: z.ZodType<LookupResult> = z.object({
  kind: EntryKindSchema,
  headword: z.string().min(1),
  partOfSpeech: z.string().nullable(),
  ipa: z.string().nullable(),
  audioUrl: z.string().nullable(),
  register: RegisterSchema,
  meaningVi: z.string(),
  definitionEn: z.string(),
  contextSenseKey: z.string(),
  contextMeaningVi: z.string(),
  contextDefinitionEn: z.string(),
  senses: z.array(SenseGroupSchema),
  examples: z.array(ExampleSchema),
  extras: LookupExtrasSchema.optional(),
  source: z.enum(["gemini", "fallback"]),
});

const ScheduleStateSchema = z.object({
  due: z.number(),
  stability: z.number(),
  difficulty: z.number(),
  scheduledDays: z.number(),
  learningSteps: z.number(),
  reps: z.number(),
  lapses: z.number(),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReview: z.number().nullable(),
});

export const CaptureContextSchema = z.object({
  sentence: z.string(),
  formSeen: z.string(),
  sourceUrl: z.string(),
  sourceTitle: z.string(),
  seenAt: z.number(),
});

export const CardSchema: z.ZodType<Card> = z.object({
  id: z.string().min(1),
  headword: z.string(),
  senseKey: z.string(),
  kind: EntryKindSchema,
  status: z.enum(["pending", "complete"]),
  data: LookupResultSchema.nullable(),
  contexts: z.array(CaptureContextSchema),
  setIds: z.array(z.string()),
  productive: z.boolean(),
  schedules: z.object({ recognition: ScheduleStateSchema, production: ScheduleStateSchema.nullable() }),
  lastLookupLapseDay: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable(),
});

export const CardSetSchema: z.ZodType<CardSet> = z.object({
  id: z.string().min(1),
  name: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable(),
});

export const LangSchema = z.enum(["vi", "en"]);
export const ThemeSettingSchema = z.enum(["system", "light", "dark"]);

/** `language` and `theme` default when missing, so settings written before Plan 3 still parse. */
export const SettingsSchema: z.ZodType<Settings> = z.object({
  displayMode: z.enum(["full", "compact"]),
  lookupTrigger: z.enum(["auto", "shortcut"]),
  activeSetId: z.string().nullable(),
  language: LangSchema.default("vi"),
  theme: ThemeSettingSchema.default("system"),
});

/** The newest backup file `version` this build can read. */
// Bump together with the `version: z.literal(1)` schema and the written `version: 1` literals (sync.ts, backup.ts).
export const SUPPORTED_BACKUP_VERSION = 1;

export const BackupFileSchema = z.object({
  version: z.literal(1),
  exportedAt: z.number(),
  cards: z.array(CardSchema),
  sets: z.array(CardSetSchema),
  settings: SettingsSchema,
});
export type BackupFile = z.infer<typeof BackupFileSchema>;
