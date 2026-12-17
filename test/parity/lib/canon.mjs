// Canonical JSON encoding shared by generate.mjs and verify.mjs.
//
//   Date            -> {"$date": "<ISO-8601>"}   ({"$date": "Invalid Date"} if invalid)
//   NaN/±Infinity   -> {"$number": "NaN" | "Infinity" | "-Infinity"}
//   undefined       -> {"$undefined": true}
//   thrown error    -> {"$error": true, "message": "..."}   (message is informational only)
//
// Works across vm realms (uses Object.prototype.toString, not instanceof).

const tag = (v) => Object.prototype.toString.call(v);

export function canon(v) {
  if (v === undefined) return { $undefined: true };
  if (v === null) return null;
  if (typeof v === "number") {
    if (Number.isNaN(v)) return { $number: "NaN" };
    if (!Number.isFinite(v)) return { $number: v > 0 ? "Infinity" : "-Infinity" };
    return v;
  }
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "function") return { $function: true };
  if (tag(v) === "[object Date]") {
    const t = v.getTime();
    return { $date: Number.isNaN(t) ? "Invalid Date" : new Date(t).toISOString() };
  }
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === "object") {
    if (v.$error === true) return { $error: true, message: String(v.message ?? "") };
    const out = {};
    for (const k of Object.keys(v)) out[k] = canon(v[k]);
    return out;
  }
  return String(v);
}

export function errorValue(e) {
  return { $error: true, message: e && e.message ? e.message : String(e) };
}

/** Run fn, returning its value or an $error marker. Supports async fns. */
export async function capture(fn) {
  try {
    return canon(await fn());
  } catch (e) {
    return errorValue(e);
  }
}

/** Key-sorted JSON used for comparisons (so key order never matters). */
export function stableStringify(v) {
  return JSON.stringify(sortKeys(v));
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
}

/** Two canonical values are equal; any two $error markers are equal. */
export function canonEqual(a, b) {
  if (a && b && a.$error === true && b.$error === true) return true;
  return stableStringify(a) === stableStringify(b);
}

/** Inverse of canon() for golden INPUTS: {$date} -> Date, {$number} -> number, {$undefined} -> undefined. */
export function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === "object") {
    if (typeof v.$date === "string" && Object.keys(v).length === 1) return new Date(v.$date === "Invalid Date" ? NaN : v.$date);
    if (typeof v.$number === "string" && Object.keys(v).length === 1) return Number(v.$number);
    if (v.$undefined === true && Object.keys(v).length === 1) return undefined;
    const out = {};
    for (const k of Object.keys(v)) out[k] = decode(v[k]);
    return out;
  }
  return v;
}
