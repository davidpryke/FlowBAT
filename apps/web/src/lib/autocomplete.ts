// Port of client/autocomplete.coffee (share.initAutocomplete and the option
// lists). The jquery-ui widget is replaced by AutocompleteInput.vue; the term
// splitting and replacement rules are kept here as pure functions.

import { RWCUT_FIELDS, RWSTATS_VALUES } from "@flowbat/core";

export interface AutocompleteSource {
  options: readonly string[];
  /** Completions for the value part of `--option=value,value`. */
  values?: Readonly<Record<string, readonly string[]>>;
  /** Options that take no value: completed with a trailing space instead of "=". */
  optionsWithoutValues?: readonly string[];
}

/** $.ui.autocomplete.filter: case-insensitive substring match. */
export function filterItems(items: readonly string[], term: string): string[] {
  const needle = term.toLowerCase();
  return items.filter((item) => item.toLowerCase().includes(needle));
}

/** The `source` callback: suggestions for the last word of the input. */
export function suggest(text: string, source: AutocompleteSource): string[] {
  const words = text.split(/\s/);
  const optvalue = (words.pop() ?? "").split("=");
  if (optvalue.length === 2) {
    const splinters = (optvalue[1] ?? "").split(",");
    const splinter = splinters.pop() ?? "";
    return filterItems(source.values?.[optvalue[0] ?? ""] ?? [], splinter);
  }
  return filterItems(source.options, optvalue[0] ?? "");
}

/** The `select` callback: replace the last word (or the last value of it) with the chosen item. */
export function applySuggestion(text: string, item: string, source: AutocompleteSource): string {
  const terms = text.split(/\s/);
  const optvalue = (terms.pop() ?? "").split("=");
  if (optvalue.length === 2) {
    const splinters = (optvalue[1] ?? "").split(",");
    splinters.pop();
    splinters.push(item);
    terms.push(optvalue[0] + "=" + splinters.join(","));
  } else {
    terms.push(item + ((source.optionsWithoutValues ?? []).includes(item) ? " " : "="));
  }
  return terms.join(" ");
}

/** share.rwfilterAutocompleteOptions (the stray `{"--class": []}` object became "--class"). */
export const RWFILTER_OPTIONS: readonly string[] = [
  "--class",
  "--type",
  "--flowtype",
  "--sensors",
  "--start-date",
  "--end-date",
  "--ack-flag",
  "--active-time",
  "--any-address",
  "--any-cc",
  "--any-cidr",
  "--any-index",
  "--anyset",
  "--aport",
  "--application",
  "--attributes",
  "--bytes",
  "--bytes-per-packet",
  "--cwr-flag",
  "--daddress",
  "--dcc",
  "--dcidr",
  "--dipset",
  "--dport",
  "--dtype",
  "--duration",
  "--ece-flag",
  "--etime",
  "--fin-flag",
  "--flags-all",
  "--flags-initial",
  "--flags-session",
  "--icmp-code",
  "--icmp-type",
  "--input-index",
  "--ip-version",
  "--next-hop-id",
  "--nhcidr",
  "--nhipset",
  "--not-any-address",
  "--not-any-cidr",
  "--not-anyset",
  "--not-daddress",
  "--not-dcidr",
  "--not-dipset",
  "--not-next-hop-id",
  "--not-nhcidr",
  "--not-nhipset",
  "--not-saddress",
  "--not-scidr",
  "--not-sipset",
  "--output-index",
  "--packets",
  "--protocol",
  "--psh-flag",
  "--rst-flag",
  "--saddress",
  "--scc",
  "--scidr",
  "--sipset",
  "--sport",
  "--stime",
  "--stype",
  "--syn-flag",
  "--tcp-flags",
  "--tuple-file",
  "--tuple-delimiter",
  "--tuple-direction",
  "--tuple-fields",
  "--urg-flag",
];

export const RWFILTER_SOURCE: AutocompleteSource = { options: RWFILTER_OPTIONS };

export const RWSTATS_SOURCE: AutocompleteSource = {
  options: ["--fields", "--values", "--count", "--threshold", "--percentage", "--top", "--bottom", "--bin-time"],
  values: {
    "--fields": [...RWCUT_FIELDS],
    "--values": [...RWSTATS_VALUES, ...RWCUT_FIELDS.map((f) => "distinct:" + f)],
  },
};

export const RWCOUNT_SOURCE: AutocompleteSource = {
  options: ["--bin-size", "--load-scheme", "--skip-zeroes"],
  values: {},
  optionsWithoutValues: ["--skip-zeroes"],
};
