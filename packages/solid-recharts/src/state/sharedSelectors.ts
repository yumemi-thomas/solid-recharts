// Not a recharts file: the chart-global selectors every series reads on a hover, each with one memo
// per chart (see `createSharedAppSelector`).
import { createSharedAppSelector } from "./hooks";
import {
  selectActiveTooltipDataKey,
  selectActiveTooltipDataPoints,
  selectActiveTooltipGraphicalItemId,
  selectActiveTooltipIndex,
} from "./selectors/tooltipSelectors";
import { shallowEqual } from "../util/ShallowEqual";

/** `useAppSelector(selectActiveTooltipIndex)`, shared by the chart's series. */
export const useActiveTooltipIndexSelector = createSharedAppSelector(selectActiveTooltipIndex);

/** `useAppSelector(selectActiveTooltipDataPoints, shallowEqual)`, shared by the chart's series. */
export const useActiveTooltipDataPointsSelector = createSharedAppSelector(
  selectActiveTooltipDataPoints,
  shallowEqual,
);

/** `useAppSelector(selectActiveTooltipDataKey)`, shared by the chart's series. */
export const useActiveTooltipDataKeySelector = createSharedAppSelector(selectActiveTooltipDataKey);

/** `useAppSelector(selectActiveTooltipGraphicalItemId)`, shared by the chart's series. */
export const useActiveTooltipGraphicalItemIdSelector = createSharedAppSelector(
  selectActiveTooltipGraphicalItemId,
);
