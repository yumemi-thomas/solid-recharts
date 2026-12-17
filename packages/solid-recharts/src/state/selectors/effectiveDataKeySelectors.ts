// Every graphical item has one effective dataKey.
//
// The dataKey defined directly on the graphical item always wins.
// When the item does not define its own, it inherits the dataKey of its value axis.
// The value axis is the axis where the item shows its value.
// Which one that is depends on the chart layout alone, and not on the axis `type`.
//
// This file is the single place where that rule is defined.
import { DataKey, LayoutType } from "../../util/types";
import { isNotNil } from "../../util/DataUtils";
import { RechartsRootState } from "../store";
import { AxisId } from "../cartesianAxisSlice";
import { selectChartLayout } from "../../context/chartLayoutContext";
import { createSelector } from "../createSelector";
import { arrayContentsAreEqualCheck } from "./arrayEqualityCheck";
import { AllAxisTypes } from "./selectTooltipAxisType";

/**
 * The parts of a graphical item that decide its effective dataKey.
 * Cartesian items have xAxisId and yAxisId, polar items have angleAxisId and radiusAxisId.
 */
export type GraphicalItemDataKeySource = {
  dataKey?: DataKey<unknown> | undefined;
  xAxisId?: AxisId;
  yAxisId?: AxisId;
  angleAxisId?: AxisId;
  radiusAxisId?: AxisId;
};

/**
 * Value axis is the axis where graphical items display their value,
 * as opposed to the categorical axis where they display the category (or name, or index).
 *
 * The chart layout alone decides which axis that is.
 * The axis `type` prop has no say in this: an axis in the value position is the value axis
 * even if it has `type="category"`, and the other axis is not, even if it has `type="number"`.
 */
export function isValueAxis(layout: LayoutType | undefined, axisType: AllAxisTypes): boolean {
  return (
    (layout === "horizontal" && axisType === "yAxis") ||
    (layout === "vertical" && axisType === "xAxis") ||
    (layout === "centric" && axisType === "radiusAxis") ||
    (layout === "radial" && axisType === "angleAxis")
  );
}

/**
 * Decides which dataKey reads the value of a graphical item on the given axis.
 *
 * On the value axis the graphical item wins, and the axis is the fallback.
 * On all other axes the axis wins, and the graphical item is the fallback.
 */
export function getDataKeyOnAxis(
  itemDataKey: DataKey<unknown> | undefined,
  axisDataKey: DataKey<unknown> | undefined,
  layout: LayoutType | undefined,
  axisType: AllAxisTypes,
): DataKey<unknown> | undefined {
  if (isValueAxis(layout, axisType)) {
    return itemDataKey ?? axisDataKey;
  }
  return axisDataKey ?? itemDataKey;
}

type AxisDataKeyState = Pick<RechartsRootState, "cartesianAxis" | "polarAxis">;

function getValueAxisDataKey(
  item: GraphicalItemDataKeySource,
  layout: LayoutType | undefined,
  { cartesianAxis, polarAxis }: AxisDataKeyState,
): DataKey<unknown> | undefined {
  switch (layout) {
    case "horizontal":
      return item.yAxisId == null ? undefined : cartesianAxis.yAxis[item.yAxisId]?.dataKey;
    case "vertical":
      return item.xAxisId == null ? undefined : cartesianAxis.xAxis[item.xAxisId]?.dataKey;
    case "centric":
      return item.radiusAxisId == null
        ? undefined
        : polarAxis.radiusAxis[item.radiusAxisId]?.dataKey;
    case "radial":
      return item.angleAxisId == null ? undefined : polarAxis.angleAxis[item.angleAxisId]?.dataKey;
    default:
      return undefined;
  }
}

/**
 * Returns the effective dataKey of a graphical item:
 * its own dataKey if it has one, otherwise the dataKey of its value axis,
 * or undefined if neither defines one.
 */
export function selectEffectiveDataKey(
  state: RechartsRootState,
  item: GraphicalItemDataKeySource,
): DataKey<unknown> | undefined {
  return item.dataKey ?? getValueAxisDataKey(item, selectChartLayout(state), state);
}

/**
 * Effective dataKeys of all graphical items in the chart, including the hidden ones.
 * Items that do not have any effective dataKey are skipped.
 *
 * The keys are read in the (tracked) input selector: the axis maps keep their reference
 * when an axis changes, so they cannot be inputs themselves (ADR-0002). They are read from the
 * items' dataKey sources, not from their settings: see `GraphicalItemsState.dataKeySources`.
 */
export const selectAllEffectiveGraphicalItemDataKeys: (
  state: RechartsRootState,
) => ReadonlyArray<DataKey<unknown>> = createSelector(
  [
    (state: RechartsRootState): ReadonlyArray<DataKey<unknown>> =>
      state.graphicalItems.dataKeySources
        .map((item) => selectEffectiveDataKey(state, item))
        .filter(isNotNil),
  ],
  (dataKeys) => dataKeys,
  { resultEqualityCheck: arrayContentsAreEqualCheck },
);
