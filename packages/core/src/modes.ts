import type { DisplayMode } from "./types";

export type FieldId =
  | "headword"
  | "partOfSpeech"
  | "ipa"
  | "register"
  | "meaningVi"
  | "contextMeaningVi"
  | "definitionEn"
  | "contextSentence"
  | "prepositions"
  | "wordFamily"
  | "singleVerbs"
  | "senses"
  | "examples";

/** recognition = English→Vietnamese, production = Vietnamese→English. */
export type Direction = "recognition" | "production";

export interface ModeConfig {
  id: DisplayMode;
  lookup: FieldId[];
  front: Record<Direction, FieldId[]>;
  back: Record<Direction, FieldId[]>;
}

const FULL_LOOKUP: FieldId[] = [
  "headword",
  "partOfSpeech",
  "ipa",
  "register",
  "meaningVi",
  "definitionEn",
  "contextSentence",
  "contextMeaningVi",
  // Plan 3 spec 5.4: after meaning/definition/context, before synonyms.
  "prepositions",
  "wordFamily",
  "singleVerbs",
  "senses",
  "examples",
];

const FRONT: Record<Direction, FieldId[]> = {
  recognition: ["headword", "partOfSpeech", "ipa"],
  production: ["contextMeaningVi", "partOfSpeech"],
};

/** Spec 5.3. A mode only chooses which fields are shown; data is always stored in full. */
export const MODES: Record<DisplayMode, ModeConfig> = {
  full: {
    id: "full",
    lookup: FULL_LOOKUP,
    front: FRONT,
    back: { recognition: FULL_LOOKUP, production: FULL_LOOKUP },
  },
  compact: {
    id: "compact",
    lookup: ["headword", "meaningVi"],
    front: FRONT,
    back: {
      recognition: ["contextMeaningVi", "contextSentence"],
      production: ["headword", "partOfSpeech", "ipa", "contextSentence"],
    },
  },
};
