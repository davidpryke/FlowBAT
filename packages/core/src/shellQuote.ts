// POSIX shell quoting, used for every config value, id and path interpolated
// into a SiLK command line (security addendum items 4, 5 and 6).
//
// Like Python's shlex.quote, a value made only of characters that are never
// special to the shell is returned unchanged, so ordinary commands stay
// byte-identical to the original FlowBAT output; anything else is wrapped in
// single quotes with embedded single quotes written as '"'"'.

const SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

export function shellQuote(value: unknown): string {
  const s = value === undefined || value === null ? "" : String(value);
  if (s === "") return "''";
  if (SAFE.test(s)) return s;
  return "'" + s.replace(/'/g, `'"'"'`) + "'";
}

/** True if shellQuote(value) would return the value unchanged. */
export function isShellSafe(value: string): boolean {
  return SAFE.test(value);
}
