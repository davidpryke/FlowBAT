// The write paths of the results page (results.js.coffee events), shared by its
// sub-components. Failures are reported in `actionError` and shown in the query's
// error panel, as the original wrote them into query.error.

import { ref } from "vue";
import type { Ref } from "vue";
import { intval, pivotSet, timeWindowPivots } from "@flowbat/core";
import type { QueryDto, QueryModifier } from "@flowbat/core/api";
import { errorMessage } from "../api/client.js";
import { useQueriesStore } from "../stores/queries.js";

const errors = new Map<string, Ref<string>>();

/** One error ref per query id, shared by every component of that query. */
export function queryActionError(id: string): Ref<string> {
  let r = errors.get(id);
  if (!r) {
    r = ref("");
    errors.set(id, r);
  }
  return r;
}

export function useQueryActions(id: string) {
  const store = useQueriesStore();
  const actionError = queryActionError(id);

  async function update(modifier: QueryModifier): Promise<QueryDto | undefined> {
    try {
      actionError.value = "";
      return await store.update(id, modifier);
    } catch (error) {
      actionError.value = errorMessage(error);
      return undefined;
    }
  }

  /** "click .set-property" and every single-field editor. */
  const setProperty = (property: string, value: unknown): Promise<QueryDto | undefined> =>
    update({ $set: { [property]: value } } as QueryModifier);

  /** Number fields typed into text inputs (chartHeight). */
  const setNumber = (property: string, value: string): Promise<QueryDto | undefined> =>
    setProperty(property, intval(value));

  async function execute(): Promise<void> {
    try {
      actionError.value = "";
      await store.execute(id);
    } catch (error) {
      actionError.value = errorMessage(error);
    }
  }

  /** "change .field-checkbox": $addToSet / $pull on an array field. */
  const toggleArrayValue = (property: string, value: string, checked: boolean) =>
    update(checked ? { $addToSet: { [property]: value } } : ({ $pull: { [property]: value } } as QueryModifier));

  /** "click .fieldset-toggle" */
  function toggleFieldset(query: QueryDto, fieldset: string) {
    const expanded = query.expandedFieldsets.includes(fieldset);
    return update(expanded ? { $pull: { expandedFieldsets: fieldset } } : { $addToSet: { expandedFieldsets: fieldset } });
  }

  /** "click .add-to-query": share.Pivoting.execute via core pivotSet. */
  async function pivot(field: string, value: string): Promise<void> {
    const query = store.get(id);
    if (!query) return;
    await update({ $set: pivotSet(query, field, value) } as QueryModifier);
  }

  /** "click .add-to-query-as-before-after-time": three pivots, each on the updated query. */
  async function pivotTimeWindow(value: string, spreadMs: number): Promise<void> {
    for (const step of timeWindowPivots(value, spreadMs)) await pivot(step.field, step.value);
  }

  return { actionError, update, setProperty, setNumber, execute, toggleArrayValue, toggleFieldset, pivot, pivotTimeWindow };
}
