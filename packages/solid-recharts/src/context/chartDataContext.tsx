// Ported from recharts 3.8.1 src/context/chartDataContext.tsx (commit 7a23854).
//
// Solid deviations: `useAppDispatch` + action creators → `useAppStore()` + slice
// actions (`store.actions.chartData.*`); `useEffect` → two-arg `createEffect`
// (the cleanup is returned from the apply phase); selector hooks return
// Accessors (since `useAppSelector` does). `SetComputedData` and the BrushStartEndIndex
// type are kept local; the latter re-homes to brushUpdateContext when ported.
import { createEffect, createMemo, type Accessor } from "solid-js";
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

  // Panorama mode reuses the main chart's data, so it neither tracks nor writes it.
  // A memo, so that the store is written only when the array changes, as recharts' effect
  // (deps [chartData, dispatch, isPanorama]): an effect re-applies, and its cleanup resets the
  // Brush indexes, whenever its compute re-runs, also for the same array.
  const chartData = createMemo(() => (isPanorama ? undefined : trackData(props.chartData)));
  createEffect(chartData, (chartData) => {
    if (isPanorama) {
      return undefined;
    }
    store?.actions.chartData.setChartData(chartData);
    return () => {
      store?.actions.chartData.setChartData(undefined);
    };
  });

  return null;
};

export const SetComputedData = (props: { computedData: unknown }): JSX.Element => {
  const store = useAppStore();

  // A memo for the same reason as above: its cleanup resets the Brush indexes.
  const computedData = createMemo(() => props.computedData);
  createEffect(computedData, (computedData) => {
    store?.actions.chartData.setComputedData(computedData);
    return () => {
      store?.actions.chartData.setChartData(undefined);
    };
  });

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
