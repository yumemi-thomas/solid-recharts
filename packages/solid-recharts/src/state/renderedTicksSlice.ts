// Ported from recharts 3.8.1 src/state/renderedTicksSlice.ts (commit 7a23854).
// FULL SOLID-NATIVE REWRITE (no Redux/immer).
//
// Stores the ACTUALLY rendered ticks. The domain→ticks mapping lives in the
// cartesianAxis selectors, but CartesianAxis uses DOM measurement to decide which
// ticks to actually render; this slice stores those so a hook can return them.
import { createStore } from "solid-js";
import { TickItem } from "../util/types";
import { areRenderedTicksEqual } from "../util/propsAreEqual";
import { AxisId } from "./cartesianAxisSlice";
import { createRegistry } from "./registry";

type RenderedTicksAxisState = {
  [axisId: AxisId]: ReadonlyArray<TickItem>;
};

export type RenderedTicksState = {
  xAxis: RenderedTicksAxisState;
  yAxis: RenderedTicksAxisState;
};

export const initialRenderedTicksState: RenderedTicksState = {
  xAxis: {},
  yAxis: {},
};

/** The ticks an axis renders, as its `RenderedTicksReporter` reports them. */
export type RenderedTicksEntry = {
  axisType: "xAxis" | "yAxis";
  axisId: AxisId;
  ticks: ReadonlyArray<TickItem>;
};

export interface RenderedTicksActions {
  /**
   * Registers the ticks a mounted axis renders (see registry.ts): recharts' `RenderedTicksReporter`,
   * whose cleanup removes them when the axis unmounts or changes its id. Call it during setup.
   */
  registerRenderedTicks(read: () => RenderedTicksEntry | undefined): void;
}

export interface RenderedTicksSlice {
  readonly state: RenderedTicksState;
  readonly actions: RenderedTicksActions;
}

function applyTicks(s: RenderedTicksState, { axisType, axisId, ticks }: RenderedTicksEntry): void {
  if (!areRenderedTicksEqual(s[axisType][axisId], ticks)) {
    s[axisType][axisId] = ticks;
  }
}

export function createRenderedTicksSlice(
  initialState: RenderedTicksState = initialRenderedTicksState,
): RenderedTicksSlice {
  const reported = createRegistry<RenderedTicksEntry>();
  // The axes whose ticks the registry wrote, so that the ticks of an axis that left are removed.
  let written: ReadonlyArray<RenderedTicksEntry> = [];
  const [state] = createStore<RenderedTicksState>(
    (s) => {
      const entries = reported.values();
      for (const entry of entries) {
        applyTicks(s, entry);
      }
      for (const { axisType, axisId } of written) {
        if (!entries.some((entry) => entry.axisType === axisType && entry.axisId === axisId)) {
          delete s[axisType][axisId];
        }
      }
      written = entries;
    },
    {
      xAxis: { ...initialState.xAxis },
      yAxis: { ...initialState.yAxis },
    },
  );

  const actions: RenderedTicksActions = {
    registerRenderedTicks: reported.register,
  };

  return { state, actions };
}
