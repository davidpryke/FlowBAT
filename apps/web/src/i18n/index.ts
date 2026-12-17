import { createI18n } from "vue-i18n";
import { en } from "./en.js";

export const i18n = createI18n({
  legacy: false,
  locale: "en",
  fallbackLocale: "en",
  messages: { en },
  missingWarn: false,
  fallbackWarn: false,
});

const t = (key: string): string => i18n.global.t(key);
const te = (key: string): boolean => i18n.global.te(key);

/** The fieldI18nString helper: "rwcut.fields.<name>", falling back to the raw name. */
export function fieldLabel(name: string): string {
  const key = "rwcut.fields." + name.trim();
  return te(key) ? t(key) : name.trim();
}

/** The fieldDefinitions helper (popover text). */
export function fieldDefinition(name: string): string {
  const key = "field.definitions." + name.trim();
  return te(key) ? t(key) : "";
}
