/**
 * Stable JSON for equality checks and deterministic tie-breaks: object keys are sorted
 * recursively (by UTF-16 code units, never locale), so the same data always gives the
 * same string regardless of key insertion order. `undefined` follows JSON.stringify
 * (dropped in objects, `null` in arrays).
 */
export function canonicalJson(value: unknown): string {
  return write(value) ?? "null";
}

function write(value: unknown): string | undefined {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    const items: unknown[] = value;
    return `[${items.map((item) => write(item) ?? "null").join(",")}]`;
  }
  const entries: [string, unknown][] = Object.entries(value);
  entries.sort(([a], [b]) => compareStrings(a, b));
  const parts: string[] = [];
  for (const [key, item] of entries) {
    const json = write(item);
    if (json !== undefined) parts.push(`${JSON.stringify(key)}:${json}`);
  }
  return `{${parts.join(",")}}`;
}

/** Locale-independent string order (same result on every device). */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
