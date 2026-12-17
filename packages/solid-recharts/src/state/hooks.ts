// Solid-native replacement for recharts 3.8.1 src/state/hooks.ts.
//
// recharts bridged react-redux via `useSyncExternalStoreWithSelector`
// (`useAppSelector`) and `store.dispatch` (`useAppDispatch`). Solid needs neither:
//   - `useAppSelector(sel)` returns a reactive `Accessor` backed by `createMemo`,
//     so consumers read `selector(state)` and re-read fine-grainedly. Outside a
//     chart it returns `() => undefined` (recharts returned `undefined`), so a
//     component can still be used standalone.
//   - There is no `dispatch`/action-object indirection: `useAppStore()` exposes
//     the `{ state, actions }` store, and callers run `store.actions.<slice>.<fn>()`.
import {
  createMemo,
  createRoot,
  getOwner,
  onCleanup,
  runWithOwner,
  useContext,
  type Accessor,
  type Owner,
} from "solid-js";
import { RechartsStoreContext } from "./RechartsStoreContext";
import { registerSelectorMemos } from "./createSelector";
import type { RechartsRootState, RechartsStore } from "./store";

/**
 * Returns the chart's store (`{ state, actions }`), or `undefined` when used
 * outside a chart. Replaces recharts' `useAppDispatch` — call action functions
 * directly: `useAppStore()?.actions.chartData.setChartData(...)`.
 */
export function useAppStore(): RechartsStore | undefined {
  return useContext(RechartsStoreContext) ?? undefined;
}

/**
 * Returns a stable function that reads the current state on demand (or `undefined` outside of a
 * chart). Unlike {@link useAppSelector} it does NOT subscribe: use it to resolve state lazily
 * inside event handlers when subscribing would re-run on every store update.
 * The state is a store, so reads in a reactive scope still track: wrap those in `untrack`.
 */
export function useAppStateReader(): () => RechartsRootState | undefined {
  const store = useContext(RechartsStoreContext);
  return () => store?.state;
}

/**
 * Recharts variant of react-redux's `useSelector`, ported to Solid.
 *
 * Unlike react-redux (which throws outside its Provider), this returns an
 * accessor that yields `undefined` outside a chart — so components work both
 * inside a chart (props read from the store) and standalone (props explicit).
 *
 * @param selector pulls a value out of the root state; only called inside a chart.
 * @param equals keeps the previous value (and does not notify) when it returns true.
 * @returns an accessor for the selected value, or `undefined` outside a chart.
 */
export function useAppSelector<T>(
  selector: (state: RechartsRootState) => T,
  equals?: (prev: T, next: T) => boolean,
): Accessor<T | undefined> {
  const store = useContext(RechartsStoreContext);
  if (store == null) {
    return () => undefined;
  }
  if (equals == null) {
    return createMemo(() => selector(store.state));
  }
  return createMemo(() => selector(store.state), { equals });
}

// ---- selectors shared by every series of a chart ----------------------------------------------
//
// Not in recharts, whose `useAppSelector` reads through react-redux. Here a selector memo tracks every
// store value its selectors read, and a chart-global selector such as the active tooltip index reads
// the whole tooltip state (about 60 values plus 3 per series). With one memo per series a hover costs
// O(series²); a shared selector has one memo per chart, created under an owner the store provider made
// up front (a memo created under a captured ancestor owner from a running computation would trip
// RUN_WITH_ANCESTOR_OWNER).

const sharedSelectorOwners = new WeakMap<RechartsStore, Owner>();

/** Called by the store provider: the owner of the chart's shared selector memos. */
export function registerSharedSelectorOwner(store: RechartsStore): void {
  const owner = createRoot(() => getOwner());
  if (owner != null) {
    sharedSelectorOwners.set(store, owner);
  }
  onCleanup(registerSelectorMemos(store.state));
}

/**
 * A {@link useAppSelector} hook whose memo every component of a chart shares. For a selector that
 * takes only the state; `equals` is fixed here, so every caller gets the same comparison.
 */
export function createSharedAppSelector<T>(
  selector: (state: RechartsRootState) => T,
  equals?: (prev: T, next: T) => boolean,
): () => Accessor<T | undefined> {
  const memos = new WeakMap<RechartsStore, Accessor<T>>();
  const create = (store: RechartsStore): Accessor<T> => {
    const memo = createMemo(() => selector(store.state), equals == null ? undefined : { equals });
    return memo;
  };
  return () => {
    const store = useContext(RechartsStoreContext);
    if (store == null) {
      return () => undefined;
    }
    const existing = memos.get(store);
    if (existing != null) {
      return existing;
    }
    const owner = sharedSelectorOwners.get(store);
    if (owner == null) {
      return create(store);
    }
    const memo = runWithOwner(owner, () => create(store));
    memos.set(store, memo);
    return memo;
  };
}
