import { normalizeText, type Capture } from "@english-tool/core";

export const UI_HOST_TAG = "english-tool-ui";

export interface SelectionInfo {
  text: string;
  context: string;
  rect: DOMRect;
}

const BLOCK = "p, li, dd, dt, td, th, blockquote, figcaption, h1, h2, h3, h4, h5, h6, pre, article, section, div";
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

function elementOf(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
}

/**
 * Current selection, or null when empty, inside a form field / editable region,
 * or inside our own UI. Over-length selections are returned (the caller shows a message).
 */
export function readSelection(doc: Document): SelectionInfo | null {
  const active = doc.activeElement;
  if (active?.matches(EDITABLE)) return null;
  const sel = doc.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const text = normalizeText(sel.toString());
  if (!text) return null;
  const anchor = elementOf(sel.anchorNode);
  if (anchor?.closest(EDITABLE) || anchor?.closest(UI_HOST_TAG)) return null;
  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  return { text, context: extractContextSentence(range), rect };
}

/** The sentence around the selection (max 300 chars), taken from the nearest block element. */
export function extractContextSentence(range: Range): string {
  const selected = normalizeText(range.toString());
  const block = elementOf(range.commonAncestorContainer)?.closest(BLOCK);
  const full = (block?.textContent ?? selected).replace(/\s+/g, " ").trim();
  const at = full.indexOf(selected);
  if (at < 0) return selected.slice(0, 300);
  const before = full.slice(0, at);
  const after = full.slice(at + selected.length);
  const startMatch = before.match(/.*[.?!]\s/);
  const start = startMatch ? startMatch[0].length : 0;
  const endMatch = after.match(/[.?!](\s|$)/);
  const end = at + selected.length + (endMatch?.index !== undefined ? endMatch.index + 1 : after.length);
  let sentence = full.slice(start, end).trim();
  if (sentence.length > 300) {
    const s = Math.max(0, at - start - 120);
    sentence = sentence.slice(s, s + 300).trim();
  }
  return sentence;
}

/** Builds the capture payload for a save request from the current selection. */
export function toCapture(info: SelectionInfo, doc: Document, now: number): Capture {
  return {
    text: info.text,
    context: {
      sentence: info.context,
      formSeen: info.text,
      sourceUrl: doc.location.href,
      sourceTitle: doc.title,
      seenAt: now,
    },
  };
}
