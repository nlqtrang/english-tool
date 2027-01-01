import type { KeyValueStore } from "@english-tool/core";
import { PopupSizeSchema, type PopupSize } from "../messages";

const POPUP_SIZE_KEY = "ui:popup-size:v1";

/** Stored value is re-validated on read; anything unexpected means "use the default size". */
export async function getPopupSize(kv: KeyValueStore): Promise<PopupSize | null> {
  const parsed = PopupSizeSchema.safeParse(await kv.get<unknown>(POPUP_SIZE_KEY));
  return parsed.success ? parsed.data : null;
}

export async function setPopupSize(kv: KeyValueStore, size: PopupSize): Promise<void> {
  await kv.set(POPUP_SIZE_KEY, size);
}
