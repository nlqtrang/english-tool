import type { WorkerError } from "@english-tool/core/auth/wire";

// Response and request helpers shared by the routes. Every response is `Cache-Control: no-store`;
// CORS headers echo one allowlisted origin (never `*`) and always come with `Vary: Origin`.

const PREFLIGHT_MAX_AGE_SECONDS = "7200"; // Chromium caps preflight caching at 2 hours.

export function parseList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function baseHeaders(origin: string | null): Headers {
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  if (origin !== null) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  return headers;
}

/** JSON response. `origin` is an already-allowlisted origin, or null for no CORS headers. */
export function jsonResponse(status: number, body: unknown, origin: string | null): Response {
  const headers = baseHeaders(origin);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(status: number, error: WorkerError["error"], origin: string | null): Response {
  const body: WorkerError = { error };
  return jsonResponse(status, body, origin);
}

/** 404 for an unknown method or path. WorkerError has no "not found" code, so the body is empty. */
export function notFoundResponse(origin: string): Response {
  return new Response(null, { status: 404, headers: baseHeaders(origin) });
}

export function preflightResponse(origin: string): Response {
  const headers = baseHeaders(origin);
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Access-Control-Max-Age", PREFLIGHT_MAX_AGE_SECONDS);
  return new Response(null, { status: 204, headers });
}

/**
 * Reads a body as UTF-8 text, stopping as soon as more than `maxBytes` have arrived, so a missing or
 * lying Content-Length cannot make the Worker buffer an unbounded body. Returns null when the body is
 * too large or is not valid UTF-8.
 */
export async function readTextCapped(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string | null> {
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
