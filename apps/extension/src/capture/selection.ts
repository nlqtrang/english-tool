import { normalizeText, type Capture } from "@english-tool/core";

export const UI_HOST_TAG = "english-tool-ui";

export interface SelectionInfo {
  text: string;
  context: string;
  rect: DOMRect;
}

/** Where a capture came from. Pages use their own URL/title; the PDF viewer reports the PDF's. */
export interface CaptureSource {
  url: string;
  title: string;
}

const MAX_CONTEXT = 300;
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

/**
 * The block's text with whitespace collapsed, plus the offset where the selection starts.
 * `<br>` counts as a space: PDF.js' text layer ends each line with one and puts lines in
 * separate spans, so plain textContent would glue "Smoke" + "Discovered" together.
 */
function textWithSelectionOffset(block: Element, range: Range): { text: string; at: number; lines: LineBreak[] } {
  let text = "";
  let at = -1;
  const lines: LineBreak[] = [];
  let lineStart = 0;
  const push = (s: string) => {
    for (const ch of s) {
      if (/\s/.test(ch)) {
        if (text && !text.endsWith(" ")) text += " ";
      } else text += ch;
    }
  };
  const start = range.startContainer;
  const startChild = start.nodeType === Node.ELEMENT_NODE ? (start.childNodes[range.startOffset] ?? null) : null;
  const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n === startChild) at = text.length;
    if (n.nodeType === Node.TEXT_NODE) {
      const data = n.nodeValue ?? "";
      if (n === start) {
        push(data.slice(0, range.startOffset));
        at = text.length;
        push(data.slice(range.startOffset));
      } else push(data);
    } else if (n instanceof HTMLBRElement) {
      const prevLen = text.trimEnd().length - lineStart;
      push(" ");
      lines.push({ at: text.length, prevLen });
      lineStart = text.length;
    }
  }
  return { text: text.trim(), at, lines };
}

/** A `<br>` line break: where the next line starts, and how long the line before it was. */
interface LineBreak {
  at: number;
  prevLen: number;
}

/**
 * A line this short followed by a capitalised line is treated as a boundary even without
 * punctuation: PDF headings ("Abstract"), author/e-mail lines and titles have none.
 */
const SHORT_LINE = 40;

function isHeadingBreak(full: string, line: LineBreak): boolean {
  return line.prevLen > 0 && line.prevLen <= SHORT_LINE && /^[A-Z“"‘']/.test(full.slice(line.at));
}

/**
 * The sentence around the selection (max 300 chars), taken from the nearest block element at
 * the position the user actually selected — not the first occurrence of the same words.
 */
export function extractContextSentence(range: Range): string {
  const selected = normalizeText(range.toString());
  const block = elementOf(range.commonAncestorContainer)?.closest(BLOCK);
  if (!block) return selected.slice(0, MAX_CONTEXT);
  const { text: full, at: rawAt, lines } = textWithSelectionOffset(block, range);

  // The computed offset can be off by the selection's leading whitespace; snap to the
  // occurrence at (or just after) it, else fall back to the first occurrence.
  let at = rawAt >= 0 ? full.indexOf(selected, Math.max(0, rawAt - 2)) : -1;
  if (at < 0 || (rawAt >= 0 && at - rawAt > 2)) at = full.indexOf(selected);
  if (at < 0) return selected.slice(0, MAX_CONTEXT);

  // Sentence ends: . ? ! followed by a space, or directly by a capital/quote (PDF line joins).
  const before = full.slice(0, at);
  const after = full.slice(at + selected.length);
  const startMatch = before.match(/.*[.?!](\s|(?=[A-Z“"‘']))/);
  let start = startMatch ? startMatch[0].length : 0;
  const endMatch = after.match(/[.?!](?=\s|$|[A-Z“"‘'])/);
  let end = at + selected.length + (endMatch?.index !== undefined ? endMatch.index + 1 : after.length);
  for (const line of lines) {
    if (!isHeadingBreak(full, line)) continue;
    if (line.at > start && line.at <= at) start = line.at;
    if (line.at >= at + selected.length && line.at < end) end = line.at;
  }
  let sentence = full.slice(start, end).trim();
  if (sentence.length > MAX_CONTEXT) {
    const s = Math.max(0, at - start - 120);
    sentence = sentence.slice(s, s + MAX_CONTEXT).trim();
  }
  return sentence;
}

/** Builds the capture payload for a save request from the current selection. */
export function toCapture(info: SelectionInfo, source: CaptureSource, now: number): Capture {
  return {
    text: info.text,
    context: {
      sentence: info.context,
      formSeen: info.text,
      sourceUrl: source.url,
      sourceTitle: source.title,
      seenAt: now,
    },
  };
}
