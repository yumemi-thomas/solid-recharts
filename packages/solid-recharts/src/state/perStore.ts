// Event throttling keeps timers and the latest pointer between two events. That state belongs to one
// chart: if it were shared, an event in one chart would cancel the pending update of another one.
import type { RechartsStore } from "./store";

/**
 * Creates a lookup of mutable, non-reactive state that every chart store has its own copy of.
 * The state is garbage collected together with the store.
 */
export function createPerStoreState<T>(create: () => T): (store: RechartsStore) => T {
  const states = new WeakMap<RechartsStore, T>();
  return (store) => {
    let state = states.get(store);
    if (state === undefined) {
      state = create();
      states.set(store, state);
    }
    return state;
  };
}
