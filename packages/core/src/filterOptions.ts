// Port of share.filterOptions (lib/app.coffee): the option blacklist and
// character whitelist applied to every user-supplied SiLK option string.
//
// Deliberate changes from the original (security addendum 2026-12-17):
//  - Item 2: line breaks and other non-space/tab whitespace become a plain space,
//    so a newline can no longer act as a shell command separator.
//  - Item 3: a banned option is matched the way SiLK (getopt_long) matches long
//    options: by any prefix of the option name (`--pass=` == `--pass-destination=`),
//    as well as by names that start with a banned name (the original behaviour).
//    A banned option given without "=" also loses its separate value token.
//  - The character whitelist now runs BEFORE the blacklist, so stripped characters
//    cannot be used to assemble a banned option (`--pa%ss-destination`).
//  - Extra banned options (not in the original): --plugin (loads a shared object in
//    rwcut/rwsort/rwstats), --pager (runs a program), --output-path and --copy-input
//    (write arbitrary files).

/** Options removed from user input; each is also banned by any unambiguous prefix. */
export const BANNED_OPTIONS = [
  // original FlowBAT list
  "python-expr",
  "python-file",
  "pmap",
  "dynamic-library",
  "all-destination",
  "fail-destination",
  "pass-destination",
  "print-statistics",
  "print-volume-statistics",
  "xargs",
  // added by the TypeScript port
  "plugin",
  "pager",
  "output-path",
  "copy-input",
] as const;

/** True if `--name` would be interpreted by SiLK as (or is an alias/extension of) a banned option. */
export function isBannedOptionName(name: string): boolean {
  const n = name.toLowerCase();
  if (!n) return false;
  return BANNED_OPTIONS.some((banned) => banned.startsWith(n) || n.startsWith(banned));
}

/**
 * Remove banned options and every character outside the whitelist
 * `[space tab = - / , . : 0-9 a-z A-Z _]` plus `additionalPermittedCharacters`
 * (a regexp character-class fragment, as in the original, e.g. "\\\\\\|\\+").
 */
export function filterOptions(options: string | null | undefined, additionalPermittedCharacters = ""): string {
  let s = options === undefined || options === null ? "" : String(options);
  // Item 2: any whitespace other than space/tab (\n, \r, \v, \f, U+2028, NBSP, ...) becomes a space.
  s = s.replace(/[^\S \t]/g, " ");
  // Character whitelist (same class as the original, minus non-space/tab whitespace).
  const filter = new RegExp("[^ \\t\\=\\-\\/\\,\\.\\:0-9a-z_" + additionalPermittedCharacters + "]", "gi");
  s = s.replace(filter, "");
  // Item 3: blacklist by SiLK-style prefix. Like the original, every `--name`
  // occurrence is examined, even one embedded in another token.
  return removeBannedOptions(s);
}

const OPTION_AT = /--([A-Za-z0-9][^\s=]*)/g;
const VALUE_AFTER_EQUALS = /^=[^\s]*/;
const SEPARATE_VALUE = /^[ \t]+(?!-)[^\s]+/;

function removeBannedOptions(input: string): string {
  let s = input;
  let from = 0;
  for (;;) {
    OPTION_AT.lastIndex = from;
    const m = OPTION_AT.exec(s);
    if (!m) return s;
    const start = m.index;
    let end = start + m[0].length;
    if (!isBannedOptionName(m[1] ?? "")) {
      from = start + 1; // keep scanning inside the token, as the original regexps did
      continue;
    }
    const tail = s.slice(end);
    const value = VALUE_AFTER_EQUALS.exec(tail) ?? SEPARATE_VALUE.exec(tail);
    if (value) end += value[0].length;
    s = s.slice(0, start) + s.slice(end);
    from = start;
  }
}
