import type { Register } from "@english-tool/core";

/** Icon shown next to a register name (web and extension). Decorative: pair it with the name. */
export const REGISTER_ICON: Readonly<Record<Register, string>> = {
  common: "🗣",
  formal: "📝",
  academic: "🎓",
  unclassified: "·",
};
