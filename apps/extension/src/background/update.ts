import { z } from "zod";
import { compareVersions, fetchLatestReleaseVersion } from "@english-tool/core";

export const UPDATE_ALARM = "update-check";
export const UPDATE_PERIOD_MINUTES = 1440;
export const UPDATE_STORAGE_KEY = "updateCheck";
const STALE_MS = 24 * 60 * 60 * 1000;

const UpdateCheckSchema = z.object({
  latestVersion: z.string().nullable(),
  checkedAt: z.number(),
});
type UpdateCheck = z.infer<typeof UpdateCheckSchema>;

/** Stored result of the last successful check; invalid or missing means never checked. */
async function readCheck(): Promise<UpdateCheck | null> {
  const out = await browser.storage.local.get(UPDATE_STORAGE_KEY);
  const parsed = UpdateCheckSchema.safeParse(out[UPDATE_STORAGE_KEY]);
  return parsed.success ? parsed.data : null;
}

function isNewer(latest: string | null): latest is string {
  return latest !== null && compareVersions(latest, browser.runtime.getManifest().version) > 0;
}

/** Small badge while a newer release exists; cleared otherwise (also right after an update). */
export async function refreshBadge(): Promise<void> {
  const check = await readCheck();
  if (isNewer(check?.latestVersion ?? null)) {
    await browser.action.setBadgeBackgroundColor({ color: "#2563eb" });
    await browser.action.setBadgeText({ text: "!" });
  } else {
    await browser.action.setBadgeText({ text: "" });
  }
}

/** Asks GitHub for the latest release. A failed check changes nothing and logs nothing. */
export async function checkForUpdate(): Promise<void> {
  const latest = await fetchLatestReleaseVersion(fetch.bind(globalThis));
  if (latest === null) return;
  const value: UpdateCheck = { latestVersion: latest, checkedAt: Date.now() };
  await browser.storage.local.set({ [UPDATE_STORAGE_KEY]: value });
  await refreshBadge();
}

/** On browser start / install: fix the badge at once, then re-check if the last check is over a day old. */
export async function refreshAndMaybeCheck(): Promise<void> {
  await refreshBadge();
  const check = await readCheck();
  if (!check || Date.now() - check.checkedAt > STALE_MS) await checkForUpdate();
}

export async function getUpdateStatus(): Promise<{ latestVersion: string | null; available: boolean }> {
  const latest = (await readCheck())?.latestVersion ?? null;
  return { latestVersion: latest, available: isNewer(latest) };
}
