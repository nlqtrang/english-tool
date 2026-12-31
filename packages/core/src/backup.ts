import type { CardRepository } from "./cards/repository";
import { BackupFileSchema, type BackupFile } from "./schemas";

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

/** Validates the file, then merges by id keeping the record with the larger `updatedAt`. */
export async function importBackup(repo: CardRepository, json: string, _now: number): Promise<{ cards: number; sets: number }> {
  const file = BackupFileSchema.parse(JSON.parse(json));
  let cards = 0;
  let sets = 0;
  for (const card of file.cards) {
    const current = await repo.get(card.id);
    if (!current || card.updatedAt > current.updatedAt) {
      await repo.put(card);
      cards++;
    }
  }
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
