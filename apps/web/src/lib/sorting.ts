// share.changeQuerySorting and the dragtable "stop" handler of
// client/templates/results/table/table.js.coffee, as pure functions.

/** Next {sortField, sortReverse} after clicking a column: new -> keep direction; same -> flip; flipped twice -> off. */
export function nextSorting(
  query: { sortField: string; sortReverse: boolean },
  field: string,
): { sortField: string; sortReverse: boolean } {
  let sortField = field;
  let sortReverse = query.sortReverse;
  if (field === query.sortField) {
    if (query.sortReverse) {
      sortReverse = false;
    } else {
      sortField = "";
      sortReverse = true;
    }
  }
  return { sortField, sortReverse };
}

/**
 * New fieldsOrder after dragging a visible column. `visibleOrder` is the header
 * order after the drop and `endIndex` the dropped column's new position. The
 * moved field is re-inserted into the full fieldsOrder right after the visible
 * column that now precedes it (or first).
 */
export function reorderFields(fieldsOrder: readonly string[], visibleOrder: readonly string[], endIndex: number): string[] {
  const field = visibleOrder[endIndex];
  if (field === undefined) return [...fieldsOrder];
  const order = fieldsOrder.filter((f) => f !== field);
  if (endIndex) {
    const pivotField = visibleOrder[endIndex - 1] as string;
    const pivotIndex = order.indexOf(pivotField);
    order.splice(pivotIndex + 1, 0, field);
  } else {
    order.splice(0, 0, field);
  }
  return order;
}

export const sameOrder = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);
