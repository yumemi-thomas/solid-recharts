// Hand-rolled replacement for reselect v5 `createSelector` (ADR-0002).
//
// The port initially replaced reselect with plain functions memoized only by
// each consumer's `createMemo` (ADR-0001), which lost *shared* memoization:
// every consumer re-ran the full selector chain. This module restores
// upstream's caching contract without the dependency:
//
//   - Cache nodes live per store (WeakMap keyed on the root state object, so
//     they are GC'd with the chart) and per primitive args (nested Maps, i.e.
//     SameValueZero keying — `0` and `"0"` are distinct axis ids), mirroring
//     reselect v5's `weakMapMemoize`.
//   - A node recomputes its combiner only when one of its extracted input
//     values changes by reference (`===`, reselect's default equality). This
//     is sound because every slice follows the slice immutability contract:
//     writes replace the objects along the written path.
//   - Input selectors run tracked on EVERY evaluation — they are the sole
//     reactive surface. The combiner runs `untrack`ed and must be pure
//     over its inputs (reselect's own contract; combiners never read state).
//   - `resultEqualityCheck` (upstream's `memoizeOptions.resultEqualityCheck`)
//     keeps the previous reference when a recompute produces a value-equal
//     result, so downstream reference comparisons — and `useAppSelector`'s
//     `createMemo` equality — stop propagation.
//   - In a chart (its store provider registers the state), a cache node read by
//     a computation is also a lazy memo, which evaluates the node. Each memo
//     reads its inputs once per run, as a reselect selector computes once per
//     state, and a consumer subscribes to the memos of the selectors it calls,
//     not to every store field down the chain. Without that, a consumer's memo
//     evaluated the whole chain itself: nested selectors read the same store
//     fields again and again, in an order that changes between runs, and each
//     re-read linked the field once more (WIDE_SCOPE_DEPS: 201 links for 32
//     sources after 10 resizes). A selector read outside of any computation (an
//     event handler, the keyboard middleware) evaluates its node and makes no
//     memo.
import {
  createMemo,
  createRoot,
  getObserver,
  runWithOwner,
  untrack,
  type Accessor,
} from "solid-js";

export type CreateSelectorOptions<Result> = {
  /** When a recompute yields a value-equal result, return the previous reference. */
  resultEqualityCheck?: (previous: Result, next: Result) => boolean;
};

type InputSelector<State> = (state: State, ...args: never[]) => unknown;

type CacheNode = {
  entry?: { inputs: readonly unknown[]; result: unknown };
  children?: Map<unknown, CacheNode>;
  memo?: Accessor<unknown>;
};

/** The disposers of the selector memos of each chart, by the state object of its store. */
const selectorMemoDisposers = new WeakMap<object, Array<() => void>>();

/**
 * Called by the store provider: from then on, a selector of this state is one memo per argument
 * combination. Returns the function that disposes them, with the chart.
 */
export function registerSelectorMemos(state: object): () => void {
  const disposers: Array<() => void> = [];
  selectorMemoDisposers.set(state, disposers);
  return () => {
    selectorMemoDisposers.delete(state);
    disposers.forEach((dispose) => dispose());
  };
}

/**
 * Memoizing selector factory — the Solid-native stand-in for reselect's
 * `createSelector([inputs], combiner)`. The returned selector stays a plain
 * function callable with or without a reactive owner; all callers of the same
 * store share one cache node per argument combination.
 *
 * Input selectors must read every state path segment leading to the value they
 * extract; the combiner must be pure over the extracted values. The returned
 * function takes `...args: unknown[]` — callers annotate the exported const's
 * type (e.g. `(state, axisType, axisId) => X`), which narrows this signature.
 *
 * Typed via a precise public overload + a loose implementation signature (the
 * reselect approach): the body operates entirely on `unknown`, so it needs no
 * type assertions while callers still get full input/combiner type checking.
 */
export function createSelector<
  State extends object,
  Inputs extends readonly InputSelector<State>[],
  Result,
>(
  inputs: readonly [...Inputs],
  combiner: (...values: { [K in keyof Inputs]: ReturnType<Inputs[K]> }) => Result,
  options?: CreateSelectorOptions<Result>,
): (state: State, ...args: unknown[]) => Result;
/* @__NO_SIDE_EFFECTS__ */
export function createSelector(
  inputs: ReadonlyArray<(state: object, ...args: unknown[]) => unknown>,
  combiner: (...values: unknown[]) => unknown,
  options?: CreateSelectorOptions<unknown>,
): (state: object, ...args: unknown[]) => unknown {
  const cache = new WeakMap<object, CacheNode>();
  const resultEqualityCheck = options?.resultEqualityCheck;

  return (state: object, ...args: unknown[]): unknown => {
    let node: CacheNode = cache.get(state) ?? {};
    cache.set(state, node);
    for (const arg of args) {
      const children: Map<unknown, CacheNode> = node.children ?? new Map<unknown, CacheNode>();
      node.children = children;
      const child: CacheNode = children.get(arg) ?? {};
      children.set(arg, child);
      node = child;
    }

    const cacheNode = node;
    const evaluate = (): unknown => {
      // Tracked: the input reads are the selector's whole reactive surface.
      const values: readonly unknown[] = inputs.map((input) => input(state, ...args));

      const entry = cacheNode.entry;
      if (entry != null && values.every((value, i) => value === entry.inputs[i])) {
        return entry.result;
      }

      const result = untrack(() => combiner(...values));
      if (
        entry != null &&
        resultEqualityCheck != null &&
        resultEqualityCheck(entry.result, result)
      ) {
        entry.inputs = values;
        return entry.result;
      }
      cacheNode.entry = { inputs: values, result };
      return result;
    };

    const disposers = selectorMemoDisposers.get(state);
    if (cacheNode.memo == null && (disposers == null || getObserver() == null)) {
      // Read once, outside of any computation (an event handler, the keyboard middleware asking for the
      // coordinate of the next index): there is nothing to keep up to date, and no memo is made.
      return evaluate();
    }
    /*
     * The memo is made while another computation runs (often the memo of another selector), so it
     * is a root of its own: no running code descends from it. Lazy: it computes when it is read.
     */
    cacheNode.memo ??= runWithOwner(null, () =>
      createRoot((dispose) => {
        disposers?.push(dispose);
        return createMemo(evaluate, { lazy: true });
      }),
    );
    return cacheNode.memo();
  };
}
