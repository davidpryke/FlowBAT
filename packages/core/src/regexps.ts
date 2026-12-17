// Port of lib/regexps.coffee and the regexp helpers at the bottom of lib/app.coffee.

/** share.linkRegExp: finds links/e-mail addresses in free text (global, multiline). */
export const linkRegExp = (): RegExp =>
  new RegExp(
    [
      "(", // 1. Character before the link
      '\\s|[^a-zA-Z0-9.\\+_\\/"\\>\\-]|^',
      ")(?:", // Main group
      "(", // 2. Email address (optional)
      "[a-zA-Z0-9\\+_\\-]+",
      "(?:",
      "\\.[a-zA-Z0-9\\+_\\-]+",
      ")*@",
      ")?(", // 3. Protocol (optional)
      "http:\\/\\/|https:\\/\\/|ftp:\\/\\/",
      ")?(?:(", // 4. Domain & Subdomains
      "(?:(?:[a-z0-9_%\\-_+]*[a-z][a-z0-9_%\\-_+]*[.:])+)",
      ")(", // 5. Top-level domain
      "(?:com|ca|co|edu|gov|net|org|dev|biz|cat|int|pro|tel|mil|aero|asia|coop|info|jobs|mobi|museum|name|post|travel|local|[0-9]{2,}|[a-z]{2})",
      ")|file:\\/\\/)(", // 6. Query string (optional)
      "(?:",
      "[\\/|\\?]",
      "(?:",
      "[\\-a-zA-Z0-9_%#*&+=~!?,;:.\\/]*",
      ")*",
      ")",
      "[\\-\\/a-zA-Z0-9_%#*&+=~]",
      "|",
      "\\/?",
      ")?",
      ")(", // 7. Character after the link
      '[^a-zA-Z0-9\\+_\\/"\\<\\-]|$',
      ")",
    ].join(""),
    "mg",
  );

/** share.emailLinkRegExp */
export const emailLinkRegExp = (): RegExp => /(<[a-z]+ href=")(http:\/\/)([a-zA-Z0-9+_-]+(?:\.[a-zA-Z0-9+_-]+)*@)/g;

/**
 * share.emailRegex was /^[^@]+@[^@]+$/gi. The original's `g` flag made
 * `.test()` stateful (lastIndex); this export is non-global so it is safe to reuse.
 */
export const EMAIL_REGEX = /^[^@]+@[^@]+$/i;

/** share.escapeRegexp */
export function escapeRegexp(text: string): string {
  return text.replace(/([.?*+^$[\]\\(){}|-])/g, "\\$1");
}

/** share.createTextSearchRegexp */
export function createTextSearchRegexp(text: string, bounds: false | "left" | "right" | true = false): RegExp {
  let t = escapeRegexp(text);
  if (bounds) {
    if (bounds === "left") t = "^" + t;
    else if (bounds === "right") t = t + "$";
    else t = "^" + t + "$";
  }
  return new RegExp(t, "i");
}
