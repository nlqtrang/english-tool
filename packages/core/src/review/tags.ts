import type { Card } from "../types";

function sourceTag(card: Card): string {
  const url = card.contexts[0]?.sourceUrl ?? "";
  if (url === "") return "source:manual";
  if (url.includes("pdf-viewer.html")) return "source:pdf";
  try {
    return `source:${new URL(url).hostname}`;
  } catch {
    return "source:unknown";
  }
}

function savedTag(createdAt: number): string {
  const d = new Date(createdAt);
  return `saved:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Automatic tags derived from a card; never stored. */
export function cardTags(card: Card): string[] {
  return [
    sourceTag(card),
    `register:${card.data?.register ?? "unclassified"}`,
    `kind:${card.kind}`,
    savedTag(card.createdAt),
  ];
}
