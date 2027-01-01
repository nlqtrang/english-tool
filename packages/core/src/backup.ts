import { z } from "zod";
import type { CardRepository } from "./cards/repository";
import { BackupFileSchema, SUPPORTED_BACKUP_VERSION, type BackupFile } from "./schemas";

const VersionHeadSchema = z.object({ version: z.number().int() }).passthrough();

export async function exportBackup(repo: CardRepository, now: number): Promise<string> {
  const file: BackupFile = {
    version: 1,
    exportedAt: now,
    cards: await repo.all(),
    sets: await repo.allSets(),
    settings: await repo.getSettings(),
  };
  return JSON.stringify(file, null, 2);
}

/** The backup was written by a newer build than this one can read. */
export class BackupTooNewError extends Error {
  constructor() {
    super("Backup file was made by a newer version");
    this.name = "BackupTooNewError";
  }
}

/** Validates the file, then merges by id keeping the record with the larger `updatedAt`. */
export async function importBackup(repo: CardRepository, json: string, _now: number): Promise<{ cards: number; sets: number }> {
  const data: unknown = JSON.parse(json);
  const head = VersionHeadSchema.safeParse(data);
  if (head.success && head.data.version > SUPPORTED_BACKUP_VERSION) throw new BackupTooNewError();
  const file = BackupFileSchema.parse(data);
  let sets = 0;
  const current = new Map((await repo.all()).map((c) => [c.id, c]));
  const newer = file.cards.filter((card) => {
    const mine = current.get(card.id);
    return !mine || card.updatedAt > mine.updatedAt;
  });
  await repo.putMany(newer);
  const cards = newer.length;
  const currentSets = new Map((await repo.allSets()).map((s) => [s.id, s]));
  for (const set of file.sets) {
    const current = currentSets.get(set.id);
    if (!current || set.updatedAt > current.updatedAt) {
      await repo.putSet(set);
      sets++;
    }
  }
  return { cards, sets };
}
