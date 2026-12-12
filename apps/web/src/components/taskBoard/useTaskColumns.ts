import { useState } from "react";

import { ALL_COLUMNS, COLUMNS_KEY, parseColumns, type TaskColumn } from "./taskColumns.logic";

function read(): ReadonlyArray<TaskColumn> {
  try {
    return parseColumns(window.localStorage.getItem(COLUMNS_KEY));
  } catch {
    return ALL_COLUMNS;
  }
}

/** The Table properties the user shows, remembered on this computer. */
export function useTaskColumns() {
  const [columns, setColumnsState] = useState(read);
  const setColumns = (next: ReadonlyArray<TaskColumn>) => {
    setColumnsState(next);
    try {
      window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(next));
    } catch {
      // A blocked store keeps the choice for this visit only.
    }
  };
  return { columns, setColumns };
}
