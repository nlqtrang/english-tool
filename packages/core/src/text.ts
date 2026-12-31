import type { EntryKind } from "./types";

export const MAX_SELECTION = 500;

const EDGE_PUNCT = /^[\s"'“”‘’()[\]{}<>«»,;:]+|[\s"'“”‘’()[\]{}<>«»,;:]+$/g;

/** Trim, collapse whitespace, strip surrounding quotes/brackets/punctuation (keeps final .?!). */
export function normalizeText(s: string): string {
  return s.replace(/\s+/g, " ").replace(EDGE_PUNCT, "").trim();
}

/** 1 token → word; ends with .?! or ≥ 8 tokens → sentence; otherwise phrase. */
export function classifyKind(s: string): EntryKind {
  const text = normalizeText(s);
  const tokens = text.split(" ").filter(Boolean);
  if (tokens.length <= 1) return "word";
  if (/[.?!]$/.test(text) || tokens.length >= 8) return "sentence";
  return "phrase";
}

/** "YYYY-MM-DD" in the local time zone. */
export function localDay(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Small stable string hash (djb2), hex. */
export function djb2(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
