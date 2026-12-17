// Ported from recharts 3.8.1 src/state/selectors/lineSelectors.ts (commit 7a23854).
// `selectLinePoints` is memoized by its inputs: a Brush move re-evaluates the panorama's
// selectors, but its points only depend on the full data.
import { computeLinePoints, LinePointItem } from "../../cartesian/Line";
import { RechartsRootState } from "../store";
import { createSelector } from "../createSelector";
import { AxisId } from "../cartesianAxisSlice";
import { selectChartDataWithIndexesIfNotInPanoramaPosition4 } from "./dataSelectors";
import { selectChartLayout } from "../../context/chartLayoutContext";
import {
  selectAllErrorBarSettings,
  selectAxisWithScale,
  selectTicksOfGraphicalItem,
  selectUnfilteredCartesianItems,
} from "./axisSelectors";
import { getBandSizeOfAxis, isCategoricalAxis } from "../../util/ChartUtils";
import { ChartData } from "../chartDataSlice";
import { CartesianGraphicalItemSettings, GraphicalItemId } from "../graphicalItemsSlice";
import { LineSettings } from "../types/LineSettings";

const selectBandSize = (
  state: RechartsRootState,
  xAxisId: AxisId,
  yAxisId: AxisId,
  isPanorama: boolean,
): number | undefined => {
  const layout = selectChartLayout(state);
  if (isCategoricalAxis(layout, "xAxis")) {
    return getBandSizeOfAxis(
      selectAxisWithScale(state, "xAxis", xAxisId, isPanorama),
      selectTicksOfGraphicalItem(state, "xAxis", xAxisId, isPanorama),
      false,
    );
  }
  return getBandSizeOfAxis(
    selectAxisWithScale(state, "yAxis", yAxisId, isPanorama),
    selectTicksOfGraphicalItem(state, "yAxis", yAxisId, isPanorama),
    false,
  );
};

function isLineSettings(item: CartesianGraphicalItemSettings): item is LineSettings {
  return item.type === "line";
}

/*
 * There is a race condition where we read some data from props and some from the
 * state. The state is updated through a dispatch and is one render behind, so we
 * always read the dataKey from the state here.
 */
const selectSynchronisedLineSettings = (
  state: RechartsRootState,
  id: GraphicalItemId,
): LineSettings | undefined =>
  selectUnfilteredCartesianItems(state)
    .filter(isLineSettings)
    .find((x) => x.id === id);

export const selectLinePoints: (
  state: RechartsRootState,
  xAxisId: AxisId,
  yAxisId: AxisId,
  isPanorama: boolean,
  id: GraphicalItemId,
) => ReadonlyArray<LinePointItem> | undefined = createSelector(
  [
    selectChartLayout,
    (state: RechartsRootState, xAxisId: AxisId, _yAxisId: AxisId, isPanorama: boolean) =>
      selectAxisWithScale(state, "xAxis", xAxisId, isPanorama),
    (state: RechartsRootState, _xAxisId: AxisId, yAxisId: AxisId, isPanorama: boolean) =>
      selectAxisWithScale(state, "yAxis", yAxisId, isPanorama),
    (state: RechartsRootState, xAxisId: AxisId, _yAxisId: AxisId, isPanorama: boolean) =>
      selectTicksOfGraphicalItem(state, "xAxis", xAxisId, isPanorama),
    (state: RechartsRootState, _xAxisId: AxisId, yAxisId: AxisId, isPanorama: boolean) =>
      selectTicksOfGraphicalItem(state, "yAxis", yAxisId, isPanorama),
    (
      state: RechartsRootState,
      _xAxisId: AxisId,
      _yAxisId: AxisId,
      _isPanorama: boolean,
      id: GraphicalItemId,
    ) => selectSynchronisedLineSettings(state, id),
    selectBandSize,
    selectChartDataWithIndexesIfNotInPanoramaPosition4,
    // Not used: in recharts, adding or removing an ErrorBar of the line gives new points (the
    // line animates again) even when the domain stays the same.
    (
      state: RechartsRootState,
      _xAxisId: AxisId,
      _yAxisId: AxisId,
      _isPanorama: boolean,
      id: GraphicalItemId,
    ) => selectAllErrorBarSettings(state)[id],
  ],
  (
    layout,
    xAxis,
    yAxis,
    xAxisTicks,
    yAxisTicks,
    lineSettings,
    bandSize,
    { chartData, dataStartIndex, dataEndIndex },
  ) => {
    if (
      lineSettings == null ||
      xAxis == null ||
      yAxis == null ||
      xAxisTicks == null ||
      yAxisTicks == null ||
      xAxisTicks.length === 0 ||
      yAxisTicks.length === 0 ||
      bandSize == null ||
      (layout !== "horizontal" && layout !== "vertical")
    ) {
      return undefined;
    }

    const { dataKey, data } = lineSettings;
    let displayedData: ChartData | undefined;

    if (data != null && data.length > 0) {
      displayedData = data;
    } else {
      displayedData = chartData?.slice(dataStartIndex, dataEndIndex + 1);
    }

    if (displayedData == null) {
      return undefined;
    }

    return computeLinePoints({
      layout,
      xAxis,
      yAxis,
      xAxisTicks,
      yAxisTicks,
      dataKey,
      bandSize,
      displayedData,
    });
  },
);
