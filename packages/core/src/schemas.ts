import { z } from "zod";
import type { Card, CardSet, LookupResult, Settings } from "./types";

export const RegisterSchema = z.enum(["common", "formal", "academic", "unclassified"]);
export const EntryKindSchema = z.enum(["word", "phrase", "sentence"]);

const SynonymSchema = z.object({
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
  source: z.enum(["gemini", "fallback"]),
});

const ScheduleStateSchema = z.object({
  due: z.number(),
  stability: z.number(),
  difficulty: z.number(),
  elapsedDays: z.number(),
  scheduledDays: z.number(),
  learningSteps: z.number(),
  reps: z.number(),
  lapses: z.number(),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReview: z.number().nullable(),
});

const CaptureContextSchema = z.object({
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

export const SettingsSchema: z.ZodType<Settings> = z.object({
  displayMode: z.enum(["full", "compact"]),
  lookupTrigger: z.enum(["auto", "shortcut"]),
  activeSetId: z.string().nullable(),
});

export const BackupFileSchema = z.object({
  version: z.literal(1),
  exportedAt: z.number(),
  cards: z.array(CardSchema),
  sets: z.array(CardSetSchema),
  settings: SettingsSchema,
});
export type BackupFile = z.infer<typeof BackupFileSchema>;
