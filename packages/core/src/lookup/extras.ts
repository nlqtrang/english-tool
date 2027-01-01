import type { EntryKind, LookupExtras } from "../types";

export const EMPTY_EXTRAS: LookupExtras = { wordFamily: [], prepositions: [], singleVerbs: [] };

export function isPhrasalVerb(partOfSpeech: string | null): boolean {
  return partOfSpeech?.trim().toLowerCase() === "phrasal verb";
}

/**
 * Enforces which extras exist per kind, whatever the model returned:
 * word → wordFamily + prepositions; phrasal verb → singleVerbs; everything else → empty.
 */
export function normalizeExtras(extras: LookupExtras, kind: EntryKind, partOfSpeech: string | null): LookupExtras {
  if (kind === "word") return { wordFamily: extras.wordFamily, prepositions: extras.prepositions, singleVerbs: [] };
  if (kind === "phrase" && isPhrasalVerb(partOfSpeech)) {
    return { wordFamily: [], prepositions: [], singleVerbs: extras.singleVerbs };
  }
  return EMPTY_EXTRAS;
}
