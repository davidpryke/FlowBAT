import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HeaderSpec, TableCell } from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import EditorInput from "../src/components/editors/EditorInput.vue";
import EditorCheckbox from "../src/components/editors/EditorCheckbox.vue";
import ResultsTable from "../src/components/results/ResultsTable.vue";
import { i18n } from "../src/i18n/index.js";
import { useQueriesStore } from "../src/stores/queries.js";

beforeEach(() => {
  setActivePinia(createPinia());
});

describe("EditorInput", () => {
  it("saves 500 ms after typing stops, on Enter and on blur, only when changed", async () => {
    vi.useFakeTimers();
    const w = mount(EditorInput, { props: { value: "a" } });
    const input = w.find("input");
    await input.setValue("ab");
    expect(w.emitted("save")).toBeUndefined();
    vi.advanceTimersByTime(499);
    expect(w.emitted("save")).toBeUndefined();
    vi.advanceTimersByTime(2);
    expect(w.emitted("save")).toEqual([["ab"]]);
    await input.setValue("abc");
    await input.trigger("keydown", { key: "Enter" });
    expect(w.emitted("save")?.at(-1)).toEqual(["abc"]);
    await input.trigger("blur");
    expect(w.emitted("save")).toHaveLength(2); // unchanged: no third save
    vi.useRealTimers();
  });
});

describe("EditorCheckbox", () => {
  it("emits the new checked state", async () => {
    const w = mount(EditorCheckbox, { props: { value: false } });
    await w.find("input").setValue(true);
    expect(w.emitted("save")).toEqual([[true]]);
  });
});

describe("ResultsTable", () => {
  const header = [
    { _id: "1", name: "sIP", chartType: "string" },
    { _id: "2", name: "bytes", chartType: "number" },
  ] as unknown as HeaderSpec[];
  const rows: TableCell[][] = [
    [
      { _id: "sIP", value: "10.0.0.1" },
      { _id: "bytes", value: "2048" },
    ] as TableCell[],
  ];
  const query = {
    _id: "q1",
    output: "rwcut",
    presentation: "table",
    isUTC: true,
    sortField: "bytes",
    sortReverse: false,
    fieldsOrder: ["sIP", "bytes"],
  } as unknown as QueryDto;

  it("renders headers with a sort caret, formatted cells and a pivot menu", async () => {
    const store = useQueriesStore();
    store.update = vi.fn(async () => undefined);
    const w = mount(ResultsTable, { props: { query, header, rows }, global: { plugins: [i18n] }, attachTo: document.body });
    expect(w.find('[data-testid="th-bytes"] [data-testid="sort-asc"]').exists()).toBe(true);
    expect(w.find('[data-testid="cell-bytes"]').text()).toMatch(/2 ?KB|2048|2\.0/i);
    await w.find('[data-testid="cell-sIP"] .cell-toggle').trigger("click");
    const items = w.findAll('[data-testid="pivot-menu"] a').map((a) => a.text());
    expect(items.some((t) => t.includes("Add to query as"))).toBe(true);
    expect(items.some((t) => t.includes("robtex"))).toBe(true);
    w.unmount();
  });
});
