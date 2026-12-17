// Ported from recharts 3.11.3 src/component/Cell.tsx.
// Deviations: React's `SVGProps<SVGElement>` → Solid's `CamelSvgProps<JSX.SVGAttributes<SVGElement>>`
// (which already names the class prop `class`); React's `displayName` is dropped.
//
// recharts finds the cells of a graphical item among its children by type,
// `findAllByType(children, Cell)` (src/util/ReactUtils.ts:83-105, used by Pie.tsx:627 and
// useCells.ts). A Solid element is what it renders, so a <Cell> renders an empty fragment that
// carries its props: it inserts nothing, and {@link collectCells} finds it in the resolved
// children. A <Cell> that appears later (in a `<Show>`, a new `<For>` row) changes what the
// children resolve to, so the cells are found again.
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createMemo, untrack, type Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";

export interface CellProps extends CamelSvgProps<JSX.SVGAttributes<SVGElement>> {
  /**
   * The fill color.
   */
  fill?: string;
  /**
   * The stroke color.
   */
  stroke?: string;
}

const cellProps = Symbol("recharts.cell");

/** What a <Cell> renders: no element, and its props for the graphical item that reads it. */
type CellElement = never[] & { readonly [cellProps]: CellProps };

const isCellElement = (value: unknown): value is CellElement =>
  Array.isArray(value) && cellProps in value;

/**
 * Cell component used to define colors and styles of chart elements.
 *
 * This component is now deprecated and will be removed in Recharts 4.0.
 *
 * Please use the `shape` prop or `content` prop on the respective chart components
 * to customize the rendering of chart elements instead of using `Cell`.
 *
 * @see {@link https://recharts.github.io/en-US/guide/cell/ Guide: Migrate from Cell component to shape prop}
 *
 * @deprecated
 * @consumes CellReader
 */
export const Cell = (props: CellProps): JSX.Element => {
  const element: CellElement = Object.assign([], { [cellProps]: props });
  return element;
};

/**
 * A zero-argument function among evaluated children: an accessor (a `<For>`, a `<Show>`) whose
 * value is more children.
 */
const isChildAccessor = (value: unknown): value is () => unknown =>
  typeof value === "function" && value.length === 0;

/** Nothing rendered: an empty list, or a `<Show>` that is off. */
const isEmptyChild = (value: unknown): boolean =>
  value == null || typeof value === "boolean" || (Array.isArray(value) && value.length === 0);

/** Whether `value`, resolved, has a <Cell> in it. Calls the accessors it meets, untracked. */
function hasCell(value: unknown): boolean {
  let current = value;
  while (isChildAccessor(current)) {
    current = untrack(current);
  }
  if (isCellElement(current)) {
    return true;
  }
  if (Array.isArray(current)) {
    const items: ReadonlyArray<unknown> = current;
    return items.some(hasCell);
  }
  return false;
}

/**
 * The props of the <Cell>s in `value`, in document order, as `findAllByType` lists them. The
 * accessors are called and the arrays flattened, as Solid's insertion does, which also creates the
 * rows of a `<For>` (it builds them when its accessor is first read). Run in a computation, this
 * subscribes it to the accessors that hold cells, or nothing yet (a `<For>` of cells, a `<Show>` that
 * is off), so that a cell added later is found. Elements are not searched: recharts only lists the
 * children, not what they render, so the computation does not subscribe to an accessor that renders
 * elements (a sibling component's output, such as a LabelList, whose labels follow the cells).
 */
function findCells(value: unknown, out: CellProps[]): void {
  let current = value;
  while (isChildAccessor(current)) {
    const accessor = current;
    const resolved = untrack(accessor);
    if (!isEmptyChild(resolved) && !hasCell(resolved)) {
      return;
    }
    current = accessor();
  }
  if (isCellElement(current)) {
    out.push(current[cellProps]);
    return;
  }
  if (Array.isArray(current)) {
    const items: ReadonlyArray<unknown> = current;
    for (const item of items) {
      findCells(item, out);
    }
  }
}

/**
 * At most this many cells are copied by one memo ({@link snapshotCells}). A cell prop that reads its
 * row (`fill={colors[i() % 3]}` in a `<For>`) is one source per cell, and the selectors need the
 * props of every cell together, as recharts spreads `cells[i].props` into each entry.
 */
const CHUNK_SIZE = 64;

/** A single shared reference for "no Cell children", by far the most common case. */
const noCells: ReadonlyArray<CellProps> = [];

const cellIsEqual = (left: CellProps, right: CellProps): boolean => {
  const leftEntries = Object.entries(left);
  return (
    leftEntries.length === Object.keys(right).length &&
    leftEntries.every(
      ([key, value]) => Object.hasOwn(right, key) && Object.is(value, Reflect.get(right, key)),
    )
  );
};

/** Two lists of cell snapshots with the same props, cell by cell. */
export const cellListsAreEqual = (
  a: ReadonlyArray<CellProps>,
  b: ReadonlyArray<CellProps>,
): boolean =>
  a === b ||
  (a.length === b.length &&
    a.every((cell, index) => {
      const other = b[index];
      return other != null && (cell === other || cellIsEqual(cell, other));
    }));

/**
 * Plain copies of the cells' props, kept up to date: a Cell prop that changes yields a new list.
 * recharts reads `cell.props` when it computes the shapes (src/polar/Pie.tsx:1119); here the copies
 * are made in memos of {@link CHUNK_SIZE} cells each, so that no computation subscribes to the props
 * of every cell, and a selector that reads the list subscribes to one memo.
 *
 * Call it in an owned scope: the memos live as long as that scope.
 */
export function snapshotCells(cells: ReadonlyArray<CellProps>): Accessor<ReadonlyArray<CellProps>> {
  if (cells.length === 0) {
    return () => noCells;
  }
  const chunks: Accessor<ReadonlyArray<CellProps>>[] = [];
  for (let start = 0; start < cells.length; start += CHUNK_SIZE) {
    const chunk = cells.slice(start, start + CHUNK_SIZE);
    chunks.push(
      createMemo(() => chunk.map((cell) => ({ ...cell })), { equals: cellListsAreEqual }),
    );
  }
  const first = chunks[0];
  if (chunks.length === 1 && first != null) {
    return first;
  }
  return createMemo(() => chunks.flatMap((chunk) => chunk()), { equals: cellListsAreEqual });
}

/** The props of the <Cell>s among `children`. */
const cellsOf = (children: JSX.Element): ReadonlyArray<CellProps> => {
  const cells: CellProps[] = [];
  findCells(children, cells);
  return cells;
};

/**
 * Renders the children of a graphical item and hands over the props of the <Cell>s among them.
 * This lets the item establish contexts (the polar label context of a Pie) around its children,
 * which are created once, under that provider.
 *
 * The children are evaluated once and rendered; the cells are found in that same evaluation by a
 * second memo, which follows the accessors (a `<For>` of cells, a `<Show>`). A row added to the
 * list therefore finds the cells again without creating the other children again, as React keeps
 * them mounted while recharts finds the cells in new children (src/polar/Pie.tsx:627,
 * 1339-1349). `onCells` receives the cells as plain props ({@link snapshotCells}) once, as an
 * accessor that updates when a cell or one of its props changes.
 */
export function CellReader(props: {
  children: JSX.Element;
  onCells: (cells: Accessor<ReadonlyArray<CellProps>>) => void;
}): JSX.Element {
  const children = createMemo(() => props.children);
  const cells = createMemo(() => cellsOf(children()));
  const snapshots = createMemo(() => snapshotCells(cells()));
  const current = createMemo(() => snapshots()());
  // The consumer stores the accessor once; reading it subscribes the consumer, not this component.
  untrack(() => props.onCells(current));
  return <>{children()}</>;
}

/**
 * The props of the <Cell>s among `childrenAccessor`, in document order — recharts'
 * `useMemo(() => findAllByType(children, Cell), [children])`. The children are evaluated here, apart
 * from where the graphical item renders them, and evaluated again when they change: a `<For>` row
 * added, a `<Show>` that turns on, a getter that reads a signal.
 */
export const collectCells = (
  childrenAccessor: () => JSX.Element,
): Accessor<ReadonlyArray<CellProps>> => createMemo(() => cellsOf(childrenAccessor()));
