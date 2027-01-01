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

/** Another member of a word's family (words only), e.g. "dependence" for "depend". */
export interface WordFamilyItem {
  word: string;
  partOfSpeech: string;
  meaningVi: string;
}

/** A dependent preposition / pattern (words only), e.g. "depend on sb/sth". */
export interface PrepositionPattern {
  pattern: string;
  meaningVi: string;
  example: string;
}

/**
 * Gemini-only lookup additions (Plan 3 spec 5.4). Empty arrays mean "fetched, none exist".
 * `singleVerbs` is filled for phrasal verbs only.
 */
export interface LookupExtras {
  wordFamily: WordFamilyItem[];
  prepositions: PrepositionPattern[];
  singleVerbs: Synonym[];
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
  /** Absent = not fetched yet (saved before Plan 3, or fallback data); never set by the fallback. */
  extras?: LookupExtras;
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
/** UI language. Card content stays Vietnamese meaning + English definition in both. */
export type Lang = "vi" | "en";
export type ThemeSetting = "system" | "light" | "dark";

export interface Settings {
  displayMode: DisplayMode;
  lookupTrigger: LookupTrigger;
  activeSetId: string | null;
  language: Lang;
  theme: ThemeSetting;
}
