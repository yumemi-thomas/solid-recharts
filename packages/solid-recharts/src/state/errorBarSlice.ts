// Ported from recharts 3.8.1 src/state/errorBarSlice.ts (commit 7a23854).
//
// FULL SOLID-NATIVE REWRITE (no Redux/immer). Keyed by the graphical item's id;
// each item holds an array of ErrorBarsSettings, derived from what the mounted
// ErrorBars register (registry.ts).
import { createStore } from "solid-js";
import { createRegistry } from "./registry";
import type { ErrorBarDirection } from "../cartesian/ErrorBar";
import { DataKey } from "../util/types";
import { GraphicalItemId } from "./graphicalItemsSlice";

/**
 * ErrorBars have many settings, but only the ones an axis needs to extend its
 * domain are reported to the store: the direction and the dataKey.
 */
export type ErrorBarsSettings = {
  /**
   * Only meaningful in Scatter (both directions possible); elsewhere it's derived
   * from the chart layout.
   */
  direction: ErrorBarDirection;
  /** Which data property each ErrorBar reads; can stretch the axis domain. */
  dataKey: DataKey<unknown>;
};

export type ErrorBarsState = Record<GraphicalItemId, ReadonlyArray<ErrorBarsSettings>>;

export const initialErrorBarsState: ErrorBarsState = {};

interface AddPayload {
  itemId: GraphicalItemId;
  errorBar: ErrorBarsSettings;
}

export interface ErrorBarsActions {
  /**
   * Registers an ErrorBar for as long as it is mounted (see registry.ts): recharts' `SetErrorBarContext`
   * dispatches. Call it during the ErrorBar's setup.
   */
  registerErrorBar(read: () => AddPayload | undefined): void;
}

export interface ErrorBarsSlice {
  readonly state: ErrorBarsState;
  readonly actions: ErrorBarsActions;
}

const sameErrorBars = (
  a: ReadonlyArray<ErrorBarsSettings> | undefined,
  b: ReadonlyArray<ErrorBarsSettings>,
): boolean => a != null && a.length === b.length && a.every((errorBar, i) => errorBar === b[i]);

export function createErrorBarSlice(
  initialState: ErrorBarsState = initialErrorBarsState,
): ErrorBarsSlice {
  const errorBars = createRegistry<AddPayload>({
    initial: Object.entries(initialState).flatMap(([itemId, list]) =>
      list.map((errorBar) => ({ itemId, errorBar })),
    ),
  });
  // Each item's ErrorBars, in registration order. An item whose last ErrorBar left keeps an empty list,
  // as recharts' `removeErrorBar` filters the list of the item.
  const [state] = createStore<ErrorBarsState>(
    (s) => {
      const lists = new Map<GraphicalItemId, ErrorBarsSettings[]>();
      for (const { itemId, errorBar } of errorBars.values()) {
        const list = lists.get(itemId) ?? [];
        list.push(errorBar);
        lists.set(itemId, list);
      }
      for (const [itemId, list] of lists) {
        if (!sameErrorBars(s[itemId], list)) {
          s[itemId] = list;
        }
      }
      for (const itemId of Object.keys(s)) {
        const current = s[itemId];
        if (!lists.has(itemId) && current != null && current.length > 0) {
          s[itemId] = [];
        }
      }
    },
    {},
    { shallow: true },
  );

  const actions: ErrorBarsActions = { registerErrorBar: errorBars.register };

  return { state, actions };
}
