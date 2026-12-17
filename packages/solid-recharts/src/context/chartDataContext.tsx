// Ported from recharts 3.8.1 src/context/chartDataContext.tsx (commit 7a23854).
//
// Solid deviations: `useAppDispatch` + action creators → `useAppStore()` + slice
// actions (`store.actions.chartData.*`); the dispatching `useEffect`s → registrations
// (state/registry.ts), which the slice follows as the effects do; selector hooks return
// Accessors (since `useAppSelector` does). `SetComputedData` and the BrushStartEndIndex
// type are kept local; the latter re-homes to brushUpdateContext when ported.
import type { Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ChartData } from "../state/chartDataSlice";
import { trackData } from "../state/opaque";
import { useAppSelector, useAppStore } from "../state/hooks";
import { RechartsRootState } from "../state/store";
import { useIsPanorama } from "./PanoramaContext";

interface BrushStartEndIndex {
  startIndex: number;
  endIndex: number;
}

export const ChartDataContextProvider = (props: {
  chartData: ChartData | undefined;
}): JSX.Element => {
  const store = useAppStore();
  const isPanorama = useIsPanorama();

  // Panorama mode reuses the main chart's data, so it registers nothing. The slice follows the
  // registered data as recharts' effect (deps [chartData, dispatch, isPanorama]) does: it applies a new
  // array, and resets the Brush indexes, when the array changes.
  if (store != null && !isPanorama) {
    store.actions.chartData.registerChartData(() => ({ chartData: trackData(props.chartData) }));
  }

  return null;
};

export const SetComputedData = (props: { computedData: unknown }): JSX.Element => {
  const store = useAppStore();
  store?.actions.chartData.registerComputedData(() => ({ computedData: props.computedData }));
  return null;
};

const selectChartData = (state: RechartsRootState): ChartData | undefined =>
  state.chartData.chartData;

/**
 * Returns the chart's `data` array (set on the chart root), or `undefined`.
 * @deprecated use a more specific selector depending on how the graphical item identifies its data.
 */
export const useChartData = (): Accessor<ChartData | undefined> => useAppSelector(selectChartData);

const selectDataIndex = (state: RechartsRootState): BrushStartEndIndex => {
  const { dataStartIndex, dataEndIndex } = state.chartData;
  return { startIndex: dataStartIndex, endIndex: dataEndIndex };
};

/**
 * startIndex and endIndex are data boundaries set through Brush.
 */
export const useDataIndex = (): Accessor<BrushStartEndIndex | undefined> => {
  return useAppSelector(selectDataIndex);
};
