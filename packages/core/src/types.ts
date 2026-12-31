/** Register label for a headword, synonym or example. */
export type Register = "common" | "formal" | "academic" | "unclassified";

export type EntryKind = "word" | "phrase" | "sentence";

export interface Synonym {
  text: string;
  register: Register;
  meaningVi: string;
  definitionEn: string;
}

export interface SenseGroup {
  /** 1–3 lowercase English words naming the sense, stable across contexts (e.g. "prove"). */
  senseKey: string;
  label: string;
  meaningVi: string;
  definitionEn: string;
  synonyms: Synonym[];
}

export interface Example {
  text: string;
  register: Register;
}

export interface LookupResult {
  kind: EntryKind;
  /** Lemma for words, cleaned text for phrases/sentences. */
  headword: string;
  partOfSpeech: string | null;
  ipa: string | null;
  audioUrl: string | null;
  register: Register;
  meaningVi: string;
  definitionEn: string;
  /** Which SenseGroup the context sentence uses ("" when unknown, e.g. fallback). */
  contextSenseKey: string;
  contextMeaningVi: string;
  contextDefinitionEn: string;
  senses: SenseGroup[];
  examples: Example[];
  source: "gemini" | "fallback";
}

export interface CaptureContext {
  sentence: string;
  formSeen: string;
  sourceUrl: string;
  sourceTitle: string;
  seenAt: number;
}

export interface Capture {
  text: string;
  context: CaptureContext;
}

/** JSON-safe mirror of a ts-fsrs Card (dates as epoch ms). */
export interface ScheduleState {
  due: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3;
  lastReview: number | null;
}

export interface Card {
  id: string;
  headword: string;
  senseKey: string;
  kind: EntryKind;
  status: "pending" | "complete";
  data: LookupResult | null;
  /** Newest last. */
  contexts: CaptureContext[];
  setIds: string[];
  productive: boolean;
  schedules: { recognition: ScheduleState; production: ScheduleState | null };
  /** Local day ("YYYY-MM-DD") of the last automatic "Again" caused by a repeat lookup. */
  lastLookupLapseDay: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface CardSet {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type DisplayMode = "full" | "compact";
export type LookupTrigger = "auto" | "shortcut";

export interface Settings {
  displayMode: DisplayMode;
  lookupTrigger: LookupTrigger;
  activeSetId: string | null;
}
