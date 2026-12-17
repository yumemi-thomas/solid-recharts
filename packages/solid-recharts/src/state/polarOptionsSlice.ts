// Ported from recharts 3.8.1 src/state/polarOptionsSlice.ts (commit 7a23854).
//
// FULL SOLID-NATIVE REWRITE. recharts' slice state is `PolarChartOptions | null`
// (a nullable top-level value). Solid's `createStore` requires an object, so the
// nullable value is wrapped in a `{ current }` store; `store.ts` re-exposes it as
// a reactive `polarOptions` getter so `state.polarOptions` stays `… | null`.
// The immer reducer (recharts src/state/polarOptionsSlice.ts:17-27) assigns the six
// fields on the draft, which yields a new object when one of them changed and the
// same object when none did: `patched` is that write. The options are replaced as a
// whole, so the store is shallow.
import { createStore } from "solid-js";
import { patched } from "./patched";
import { createRegistry, followRegistry } from "./registry";

export type PolarChartOptions = {
  cx: number | string;
  cy: number | string;
  startAngle: number;
  endAngle: number;
  innerRadius: number | string;
  outerRadius: number | string;
};

export type PolarChartState = PolarChartOptions | null;

export interface PolarOptionsActions {
  /**
   * Registers the polar props of the mounted chart root (see registry.ts): recharts'
   * `ReportPolarOptions`. Call it during setup.
   */
  registerPolarOptions(read: () => PolarChartOptions | undefined): void;
}

export interface PolarOptionsSlice {
  /** Wrapper around the nullable value; read `state.current`. */
  readonly state: { readonly current: PolarChartState };
  readonly actions: PolarOptionsActions;
}

function applyPolarOptions(s: { current: PolarChartState }, payload: PolarChartOptions): void {
  const prev = s.current;
  if (prev === null) {
    s.current = payload;
    return;
  }
  s.current = patched(prev, {
    startAngle: payload.startAngle,
    endAngle: payload.endAngle,
    cx: payload.cx,
    cy: payload.cy,
    innerRadius: payload.innerRadius,
    outerRadius: payload.outerRadius,
  });
}

export function createPolarOptionsSlice(initialState: PolarChartState = null): PolarOptionsSlice {
  const options = createRegistry<PolarChartOptions>();
  const follow = followRegistry(options, applyPolarOptions);
  const [state] = createStore<{ current: PolarChartState }>(
    (s) => follow(s),
    { current: initialState },
    { shallow: true },
  );

  const actions: PolarOptionsActions = {
    registerPolarOptions: options.register,
  };

  return { state, actions };
}
