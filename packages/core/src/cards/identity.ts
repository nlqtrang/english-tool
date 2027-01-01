/** Card identity: lemma/normalized text + sense. Same key = same card. */
export function cardKey(headword: string, senseKey: string): string {
  return `${headword.trim().toLowerCase()}|${senseKey.trim().toLowerCase()}`;
}
