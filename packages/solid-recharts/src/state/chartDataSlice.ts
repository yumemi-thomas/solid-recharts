// Ported from recharts 3.8.1 src/state/chartDataSlice.ts (commit 7a23854).
//
// FULL SOLID-NATIVE REWRITE of the state layer (no Redux — see the project's
// state-architecture decision). A "slice" becomes a factory that creates a Solid
// `createStore` plus action functions that update it with draft-first setters.
// The reducer + action-creator shape of RTK is gone; consumers call the action
// functions directly, and selectors read `state` inside a `createMemo`.
//
// `castDraft`/immer are unnecessary — Solid's store setter takes a mutable draft.
import { createStore } from "solid-js";
import { BrushStartEndIndex } from "../context/brushUpdateContext";
import { toOpaqueArray } from "./opaque";

/**
 * This is the data that's coming through main chart `data` prop
 * Recharts is very flexible in what it accepts so the type is very flexible too.
 * This will typically be an object, and various components will provide various `dataKey`
 * that dictates how to pull data from that object.
 *
 * TL;DR: before dataKey
 *
 * @inline
 */
export type ChartData<DataPointType = unknown> = ReadonlyArray<DataPointType>;

/**
 * So this is the same unknown type as ChartData but this is after the dataKey has been applied.
 * We still don't know what the type is - that depends on what exactly it was before the dataKey application,
 * and the dataKey can return whatever anyway - but let's keep it separate as a form of documentation.
 *
 * TL;DR: ChartData after dataKey.
 */
export type AppliedChartData = ReadonlyArray<{ value: unknown }>;

export type ChartDataState = {
  chartData: ChartData | undefined;
  /**
   * store a copy of chart data after it has been processed by each chart's specific
   * compute functions. TODO: add other charts besides Sankey
   */
  computedData: unknown;
  /**
   * Using Brush, users can choose where they want to zoom in.
   * This is zero-based index of the starting data point.
   */
  dataStartIndex: number;
  /**
   * Using Brush, users can choose where they want to zoom in.
   * This is zero-based index of the last data point.
   */
  dataEndIndex: number;
};

export const initialChartDataState: ChartDataState = {
  chartData: undefined,
  computedData: undefined,
  dataStartIndex: 0,
  dataEndIndex: 0,
};

/**
 * Brush start and end indexes address the chart-level data array. Their initial value is
 * `0` and `0`, which is also a valid selection of the first data item, so they can only be
 * applied when the chart has data of its own. Charts where every graphical item brings its
 * own data leave the indexes at the initial value, and slicing with them would cut every
 * item array down to its first entry.
 *
 * @param chartDataState the chart data slice state
 * @returns a `[startIndex, endIndex]` pair, inclusive on both ends
 */
export function getBrushSliceIndexes({
  chartData,
  dataStartIndex,
  dataEndIndex,
}: ChartDataState): [startIndex: number, endIndex: number] {
  if (chartData == null || chartData.length === 0) {
    return [0, Infinity];
  }
  return [dataStartIndex, dataEndIndex];
}

type BrushStartEndIndexActionPayload = Partial<BrushStartEndIndex>;

export interface ChartDataActions {
  setChartData(chartData: ChartData | undefined): void;
  setComputedData(computedData: unknown): void;
  setDataStartEndIndexes(payload: BrushStartEndIndexActionPayload): void;
}

export interface ChartDataSlice {
  readonly state: ChartDataState;
  readonly actions: ChartDataActions;
}

/**
 * Creates the chartData slice: a reactive store plus its action functions.
 * Equivalent to recharts' `createSlice({ name: 'chartData', ... })`, but the
 * store is a Solid store and the actions mutate it directly.
 */
export function createChartDataSlice(
  initialState: ChartDataState = initialChartDataState,
): ChartDataSlice {
  const [state, setState] = createStore<ChartDataState>({ ...initialState }, { shallow: true });

  const actions: ChartDataActions = {
    setChartData(chartData) {
      setState((s) => {
        // Stored opaque (frozen copy): readers track the array reference, not each row.
        s.chartData = chartData == null ? chartData : toOpaqueArray(chartData);
        if (chartData == null) {
          s.dataStartIndex = 0;
          s.dataEndIndex = 0;
          return;
        }
        if (chartData.length > 0 && s.dataEndIndex !== chartData.length - 1) {
          s.dataEndIndex = chartData.length - 1;
        }
        // A start index from the previous data can point outside the new data.
        if (chartData.length > 0) {
          s.dataStartIndex = Math.min(Math.max(s.dataStartIndex, 0), chartData.length - 1);
        }
      });
    },
    setComputedData(computedData) {
      setState((s) => {
        s.computedData = computedData;
      });
    },
    setDataStartEndIndexes({ startIndex, endIndex }) {
      setState((s) => {
        // Keep both indexes inside the data, so a brush range that is out of bounds cannot
        // produce NaN positions.
        const lastIndex =
          s.chartData != null && s.chartData.length > 0 ? s.chartData.length - 1 : undefined;
        const clamp = (index: number): number =>
          lastIndex == null ? index : Math.min(Math.max(index, 0), lastIndex);
        if (startIndex != null) {
          s.dataStartIndex = clamp(startIndex);
        }
        if (endIndex != null) {
          s.dataEndIndex = clamp(endIndex);
        }
      });
    },
  };

  return { state, actions };
}
