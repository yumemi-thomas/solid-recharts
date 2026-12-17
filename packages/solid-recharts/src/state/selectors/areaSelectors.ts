// Ported from recharts 3.8.1 src/state/selectors/areaSelectors.ts (commit 7a23854).
// Memoized by their inputs like upstream (ADR-0002). Stacked areas are wired:
// `selectGraphicalItemStackedData` reads this area's stack series off the numeric
// axis' stack groups, and computeArea turns it into a per-point baseLine.
import { RechartsRootState } from "../store";
import { createSelector } from "../createSelector";
import { selectStackGroups, selectUnfilteredCartesianItems } from "./axisSelectors";
import { getBandSizeOfAxis, isCategoricalAxis } from "../../util/ChartUtils";
import type { DataKey } from "../../util/types";
import { isNotNil } from "../../util/DataUtils";
import { ChartData } from "../chartDataSlice";
import { selectChartLayout } from "../../context/chartLayoutContext";
import { selectChartDataWithIndexesIfNotInPanoramaPosition3 } from "./dataSelectors";
import { selectChartBaseValue } from "./rootPropsSelectors";
import { GraphicalItemId } from "../graphicalItemsSlice";
import {
  selectXAxisIdFromGraphicalItemId,
  selectYAxisIdFromGraphicalItemId,
} from "./graphicalItemSelectors";
import {
  selectAxisWithScaleForGraphicalItem,
  selectTicksForGraphicalItem,
} from "./selectAxisForGraphicalItem";
import { AreaSettings } from "../types/AreaSettings";
import { computeArea, ComputedArea } from "../../cartesian/Area";
import { combineStackedData } from "./combiners/combineStackedData";
import { AllStackGroups, StackDataPoint } from "../../util/stacks/stackTypes";

const selectBandSize = (
  state: RechartsRootState,
  id: GraphicalItemId,
  isPanorama: boolean,
): number | undefined => {
  const layout = selectChartLayout(state);
  if (isCategoricalAxis(layout, "xAxis")) {
    return getBandSizeOfAxis(
      selectAxisWithScaleForGraphicalItem(state, "xAxis", id, isPanorama),
      selectTicksForGraphicalItem(state, "xAxis", id, isPanorama),
      false,
    );
  }
  return getBandSizeOfAxis(
    selectAxisWithScaleForGraphicalItem(state, "yAxis", id, isPanorama),
    selectTicksForGraphicalItem(state, "yAxis", id, isPanorama),
    false,
  );
};

const selectSynchronisedAreaSettings = (
  state: RechartsRootState,
  id: GraphicalItemId,
): AreaSettings | undefined => {
  const item = selectUnfilteredCartesianItems(state).find((it) => it.id === id);
  return item != null && item.type === "area" ? item : undefined;
};

// The numeric axis stacks against (the non-categorical axis): yAxis for a
// horizontal layout, xAxis for a vertical one.
const selectAreaStackGroups = (
  state: RechartsRootState,
  id: GraphicalItemId,
  isPanorama: boolean,
): AllStackGroups | undefined => {
  const layout = selectChartLayout(state);
  if (isCategoricalAxis(layout, "xAxis")) {
    return selectStackGroups(
      state,
      "yAxis",
      selectYAxisIdFromGraphicalItemId(state, id),
      isPanorama,
    );
  }
  return selectStackGroups(state, "xAxis", selectXAxisIdFromGraphicalItemId(state, id), isPanorama);
};

// This area's stack series as plain [start, end] tuples (or undefined when the
// area isn't stacked), matching recharts' selectGraphicalItemStackedData.
export const selectGraphicalItemStackedData: (
  state: RechartsRootState,
  id: GraphicalItemId,
  isPanorama: boolean,
) => ReadonlyArray<StackDataPoint> | undefined = createSelector(
  [selectAreaStackGroups, selectSynchronisedAreaSettings],
  (stackGroups, areaSettings) =>
    combineStackedData(stackGroups, areaSettings)?.map((item): StackDataPoint => [
      item[0],
      item[1],
    ]),
);

const selectStackDataKeys: (
  state: RechartsRootState,
  id: GraphicalItemId,
  isPanorama: boolean,
) => ReadonlyArray<DataKey<unknown>> | undefined = createSelector(
  [selectSynchronisedAreaSettings, selectAreaStackGroups],
  (areaSettings, stackGroups) => {
    if (areaSettings?.stackId == null || stackGroups == null) {
      return undefined;
    }
    return stackGroups[areaSettings.stackId]?.graphicalItems
      .map((item) => item.dataKey)
      .filter(isNotNil);
  },
);

export const selectArea: (
  state: RechartsRootState,
  id: GraphicalItemId,
  isPanorama: boolean,
) => ComputedArea | undefined = createSelector(
  [
    selectChartLayout,
    (state: RechartsRootState, id: GraphicalItemId, isPanorama: boolean) =>
      selectAxisWithScaleForGraphicalItem(state, "xAxis", id, isPanorama),
    (state: RechartsRootState, id: GraphicalItemId, isPanorama: boolean) =>
      selectAxisWithScaleForGraphicalItem(state, "yAxis", id, isPanorama),
    (state: RechartsRootState, id: GraphicalItemId, isPanorama: boolean) =>
      selectTicksForGraphicalItem(state, "xAxis", id, isPanorama),
    (state: RechartsRootState, id: GraphicalItemId, isPanorama: boolean) =>
      selectTicksForGraphicalItem(state, "yAxis", id, isPanorama),
    selectChartDataWithIndexesIfNotInPanoramaPosition3,
    selectBandSize,
    selectSynchronisedAreaSettings,
    selectChartBaseValue,
    selectGraphicalItemStackedData,
    selectStackDataKeys,
  ],
  (
    layout,
    xAxis,
    yAxis,
    xAxisTicks,
    yAxisTicks,
    { chartData, dataStartIndex, dataEndIndex },
    bandSize,
    areaSettings,
    chartBaseValue,
    stackedData,
    stackDataKeys,
  ) => {
    if (
      areaSettings == null ||
      (layout !== "horizontal" && layout !== "vertical") ||
      xAxis == null ||
      yAxis == null ||
      xAxisTicks == null ||
      yAxisTicks == null ||
      xAxisTicks.length === 0 ||
      yAxisTicks.length === 0 ||
      bandSize == null
    ) {
      return undefined;
    }

    const { data } = areaSettings;
    let displayedData: ChartData | undefined;
    if (data && data.length > 0) {
      displayedData = data;
    } else {
      displayedData = chartData?.slice(dataStartIndex, dataEndIndex + 1);
    }

    if (displayedData == null) {
      return undefined;
    }

    return computeArea({
      layout,
      xAxis,
      yAxis,
      xAxisTicks,
      yAxisTicks,
      areaSettings,
      displayedData,
      stackedData,
      dataStartIndex,
      chartBaseValue,
      bandSize,
      stackDataKeys,
    });
  },
);
