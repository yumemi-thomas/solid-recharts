// Ported from recharts 3.11.3 src/util/useCells.ts.
import { type Accessor, createMemo } from "solid-js";
import type { JSX } from "@solidjs/web";
import { type CellProps, collectCells } from "../component/Cell";
import { propsAreEqual } from "./propsAreEqual";

/**
 * A single shared reference for "this graphical item has no Cell children",
 * which is by far the most common case.
 */
const noCells: ReadonlyArray<CellProps> = [];

function cellsAreEqual(a: ReadonlyArray<CellProps>, b: ReadonlyArray<CellProps>): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((cell, index) => {
    const other = b[index];
    return other != null && propsAreEqual({ ...cell }, { ...other });
  });
}

/**
 * Reads the `Cell` children of a graphical item and yields an array that is stable
 * for as long as the cells themselves do not change.
 *
 * Children that are evaluated again (an inline `data.map(...)`, a `<Show>` next to the cells)
 * create new Cells. Cells are an argument to the selectors that compute the graphical item shapes,
 * so a new array here produces a new array of shapes, which changes the animationId, which starts
 * a new animation between identical values, and hides the labels while it runs.
 *
 * The cells are snapshots of the Cell props: an older Cell must not be kept for its getters,
 * because they may read from an owner that is already disposed. A prop that changes yields a new array.
 *
 * Evaluates the children, so call it once per graphical item.
 *
 * @param getChildren children of the graphical item, some of which may be `Cell` elements
 * @returns props of the Cell children, in document order
 */
export function useCells(getChildren: Accessor<JSX.Element>): Accessor<ReadonlyArray<CellProps>> {
  const cells = collectCells(getChildren);
  return createMemo(
    () => {
      const current = cells();
      return current.length === 0 ? noCells : current.map((cell) => ({ ...cell }));
    },
    { equals: cellsAreEqual },
  );
}
