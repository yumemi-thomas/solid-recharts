// Ported from recharts 3.8.1 src/component/Cell.tsx (commit 7a23854).
// Deviations: React's `SVGProps<SVGElement>` → Solid's `CamelSvgProps<JSX.SVGAttributes<SVGElement>>`
// (which already names the class prop `class`); React's `displayName` is dropped.
//
// The CellReader pattern: recharts extracts cells by walking the React element
// tree (`findAllByType(children, Cell)`). Solid has no element-descriptor tree —
// `props.children` is already-evaluated, so `<Cell>` returns nothing renderable.
// Instead each <Cell> registers its props into a module-level registrar while a
// parent (Bar/Pie/RadialBar) synchronously resolves its children inside
// `collectCells`. Cells render no DOM (the standalone <Cell /> spec asserts this).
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

/**
 * Set while a parent collects its <Cell> children (see {@link collectCells}).
 * A stack-discipline save/restore in collectCells keeps nested collections sound.
 */
let currentCellRegistrar: ((cell: CellProps) => void) | undefined;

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
  // Registers into the parent's collector when rendered inside one; renders
  // nothing either way (standalone <Cell /> → empty DOM).
  currentCellRegistrar?.(props);
  return undefined;
};

/**
 * A zero-argument function among evaluated children: an accessor (a `<For>`, a component's memo in
 * development) whose value is more children.
 */
const isChildAccessor = (value: unknown): value is () => unknown =>
  typeof value === "function" && value.length === 0;

/**
 * At most this many siblings (or cells) are read by one computation. A `<For>` of 2000 <Cell>s has
 * 2000 rows, and each cell has a getter per reactive prop: read by one computation, they would be
 * thousands of sources (Solid's `HUGE_FAN_IN` fires at 2000, its `WIDE_SCOPE_DEPS` at 200).
 */
const CHUNK_SIZE = 64;

/** A resolved child, or the memo of a chunk of resolved children (see {@link resolveChildren}). */
type ResolvedPart = { child: JSX.Element } | { chunk: Accessor<JSX.Element[]> };

/** The children of `parts`, in order. Reading a chunk subscribes the running computation to it. */
const readParts = (parts: ReadonlyArray<ResolvedPart>): JSX.Element[] =>
  parts.flatMap((part) => ("chunk" in part ? part.chunk() : [part.child]));

/**
 * Resolves `value` into `out` — calls the accessors, flattens the arrays — and so creates everything
 * it renders lazily (a `<For>` creates its rows when its accessor is first read), letting the
 * <Cell>s among them register. It runs inside a computation, which subscribes to what it reads: a
 * row added later, or a row that renders something else, runs it again. A long list is resolved by
 * one memo per {@link CHUNK_SIZE} rows, which the computation reads instead ({@link readParts}).
 */
function resolveChildren(value: unknown, out: ResolvedPart[]): void {
  let current = value;
  while (isChildAccessor(current)) {
    current = current();
  }
  if (Array.isArray(current)) {
    const items: ReadonlyArray<unknown> = current;
    if (items.length <= CHUNK_SIZE) {
      for (const item of items) {
        resolveChildren(item, out);
      }
      return;
    }
    for (let start = 0; start < items.length; start += CHUNK_SIZE) {
      const chunk = items.slice(start, start + CHUNK_SIZE);
      const resolvedChunk = createMemo(() => {
        const parts: ResolvedPart[] = [];
        for (const item of chunk) {
          resolveChildren(item, parts);
        }
        return readParts(parts);
      });
      out.push({ chunk: resolvedChunk });
    }
    return;
  }
  if (
    current == null ||
    typeof current === "string" ||
    typeof current === "number" ||
    typeof current === "boolean" ||
    typeof current === "object"
  ) {
    out.push({ child: current });
  }
}

/**
 * Resolves `children` with the cell registrar active and returns what they render, and the props of
 * the <Cell>s among them, in document order. Re-entrant: a nested collection restores the outer
 * registrar. Called in a computation, which it subscribes to the children.
 */
function collectInto(children: () => JSX.Element): {
  resolved: JSX.Element[];
  cells: ReadonlyArray<CellProps>;
} {
  const cells: CellProps[] = [];
  const parts: ResolvedPart[] = [];
  const prev = currentCellRegistrar;
  currentCellRegistrar = (cell) => cells.push(cell);
  try {
    resolveChildren(children(), parts);
    // Inside the registrar window: a chunk resolves its rows (and registers their cells) when read.
    return { resolved: readParts(parts), cells };
  } finally {
    currentCellRegistrar = prev;
  }
}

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

/**
 * Evaluates children with Cell registration active and renders them. This lets a graphical item
 * establish contexts (e.g. the polar label context) around its children — evaluated exactly once,
 * under that provider — while still collecting the <Cell>s among them.
 *
 * The children are created again when they change (a `<For>` row is added, the children getter
 * reads a signal), as recharts finds the cells again in new children. Each time, `onCells` receives
 * the cells as plain props ({@link snapshotCells}), whose accessor updates when a Cell prop changes.
 */
export function CellReader(props: {
  children: JSX.Element;
  onCells: (cells: Accessor<ReadonlyArray<CellProps>>) => void;
}): JSX.Element {
  const evaluated = createMemo(() => {
    const collected = collectInto(() => props.children);
    // The consumer stores the accessor; that write must not subscribe this memo to anything.
    untrack(() => props.onCells(snapshotCells(collected.cells)));
    return collected.resolved;
  });
  return <>{evaluated()}</>;
}

/**
 * Resolves `childrenAccessor` with the cell registrar active, so every nested <Cell> reports its
 * (reactive) props in document order. Returns the collected cells as an accessor — recomputes if the
 * children change, mirroring recharts' `useMemo(() => findAllByType(children, Cell), [children])`.
 *
 * The children are fully resolved, not just read: a `<For>` returns its rows lazily (they are created
 * when the returned accessor is first called), so without resolving it the rows' <Cell>s would
 * evaluate after this window has closed and never register. A row added later re-runs this memo (it
 * tracks the resolved children, a long list through chunk memos), which re-creates the list inside a
 * fresh window.
 */
export const collectCells = (
  childrenAccessor: () => JSX.Element,
): Accessor<ReadonlyArray<CellProps>> =>
  createMemo<ReadonlyArray<CellProps>>(() => collectInto(childrenAccessor).cells);
