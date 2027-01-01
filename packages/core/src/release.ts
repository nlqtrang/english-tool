import { z } from "zod";
import { RELEASES_LATEST_API_URL } from "./auth/config";

const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;
const FETCH_TIMEOUT_MS = 8000;

const LatestReleaseSchema = z.object({ tag_name: z.string() });

/** `v1.2.3` → `"1.2.3"`; anything else (`v1.0`, `1.0.0`, `v1.0.0-beta`) → null. */
export function parseReleaseTag(tag: string): string | null {
  const m = TAG_PATTERN.exec(tag);
  return m ? `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}` : null;
}

/** Numeric comparison of two `X.Y.Z` versions, part by part. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** The latest GitHub release as `"X.Y.Z"`, or null on any failure (no release, rate limit, offline, odd tag). */
export async function fetchLatestReleaseVersion(fetchFn: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchFn(RELEASES_LATEST_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = LatestReleaseSchema.safeParse(await res.json());
    return parsed.success ? parseReleaseTag(parsed.data.tag_name) : null;
  } catch {
    return null;
  }
}
