// Ported from recharts 3.8.1 src/state/selectors/funnelSelectors.ts (commit 7a23854).
// Solid-native plain selector (no reselect). The funnel settings are RESOLVED FROM
// PROPS (not a graphical-items slice) and passed in directly — the only store reads
// are the chart offset and chart-level data. Cells + per-row presentation merge here,
// mirroring the reference (cell props win over data, which wins over presentation).
import { withEntryFillColor } from "../../fill/fillDefinitions";
import {
  computeFunnelTrapezoids,
  FunnelTrapezoidItem,
  getFunnelEntryColor,
} from "../../cartesian/Funnel";
import type { LegendPayload } from "../../component/DefaultLegendContent";
import { getTooltipNameProp } from "../../util/ChartUtils";
import { ChartData } from "../chartDataSlice";
import { RechartsRootState } from "../store";
import { selectChartOffsetInternal } from "./selectChartOffsetInternal";
import { selectChartDataAndAlwaysIgnoreIndexes } from "./dataSelectors";
import { DataKey, LegendType, TooltipType } from "../../util/types";
import type { CellProps } from "../../component/Cell";
import { GraphicalItemId } from "../graphicalItemsSlice";
import { hasOwnColors, type UnthemedColors } from "../../theme/dataEntryStyles";

export type ResolvedFunnelSettings = {
  dataKey: DataKey<unknown> | undefined;
  data: ChartData | undefined;
  nameKey: DataKey<unknown> | undefined;
  tooltipType?: TooltipType;
  lastShapeType?: "triangle" | "rectangle";
  reversed?: boolean;
  customWidth?: string | number;
  cells: ReadonlyArray<CellProps>;
  presentationProps: Record<string, unknown> | null;
  /**
   * Per-index theme styles for the funnel items. Each item at index `i` gets the style at
   * `i % indexedStyles.length`. Only values not explicitly provided via props are set,
   * so an explicit prop still wins over the theme.
   */
  indexedStyles?: ReadonlyArray<Record<string, unknown>>;
  /**
   * Explicit `fill` and `stroke` props without theme contributions. Items that define their own
   * colors (in data or in Cell) get these over `indexedStyles`, so they drop the theme colors and
   * keep the other theme styles. Undefined when there is no active theme.
   */
  unthemedColors?: UnthemedColors | undefined;
  legendType?: LegendType | undefined;
  id: GraphicalItemId;
};

/** Spread an unknown data entry into a plain record (`{}` for non-objects). */
const toRecord = (entry: unknown): Record<string, unknown> =>
  typeof entry === "object" && entry != null ? { ...entry } : {};

export const selectFunnelTrapezoids = (
  state: RechartsRootState,
  funnelSettings: ResolvedFunnelSettings,
): ReadonlyArray<FunnelTrapezoidItem> => {
  const offset = selectChartOffsetInternal(state);
  const { chartData } = selectChartDataAndAlwaysIgnoreIndexes(state);
  const {
    data,
    dataKey,
    nameKey,
    tooltipType,
    lastShapeType,
    reversed,
    customWidth,
    cells,
    presentationProps,
    indexedStyles,
    unthemedColors,
    id: graphicalItemId,
  } = funnelSettings;

  let source: ChartData | undefined;
  if (data != null && data.length > 0) {
    source = data;
  } else if (chartData != null && chartData.length > 0) {
    source = chartData;
  }

  const styleForEntry = (
    entry: unknown,
    cell: CellProps | undefined,
    index: number,
  ): Record<string, unknown> => {
    const themeStyles =
      indexedStyles != null && indexedStyles.length > 0
        ? indexedStyles[index % indexedStyles.length]
        : undefined;
    if (unthemedColors != null && (hasOwnColors(entry) || hasOwnColors(cell))) {
      return { ...themeStyles, ...unthemedColors };
    }
    return { ...themeStyles };
  };

  let displayedData: ReadonlyArray<Record<string, unknown>>;
  if (source && source.length > 0) {
    displayedData = source.map((entry, index) => ({
      payload: entry,
      ...presentationProps,
      ...styleForEntry(entry, cells[index], index),
      // a fill object paints through its definition, so the trapezoid only keeps its color
      ...withEntryFillColor(toRecord(entry), entry),
      ...toRecord(cells[index]),
    }));
  } else if (cells.length > 0) {
    displayedData = cells.map((cell, index) => ({
      ...presentationProps,
      ...styleForEntry(undefined, cell, index),
      ...toRecord(cell),
    }));
  } else {
    return [];
  }

  return computeFunnelTrapezoids({
    dataKey,
    nameKey,
    displayedData,
    tooltipType,
    lastShapeType,
    reversed,
    offset,
    customWidth,
    graphicalItemId,
  });
};

export const selectFunnelLegend = (
  state: RechartsRootState,
  funnelSettings: ResolvedFunnelSettings,
): ReadonlyArray<LegendPayload> | undefined => {
  const trapezoids = selectFunnelTrapezoids(state, funnelSettings);
  if (trapezoids.length === 0) {
    return undefined;
  }
  const { dataKey, legendType } = funnelSettings;
  return trapezoids.map((item): LegendPayload => {
    const { payload } = item;
    const rawPayload: unknown =
      payload != null && typeof payload === "object" && "payload" in payload
        ? payload.payload
        : payload;
    return {
      value: getTooltipNameProp(item.name, dataKey),
      dataKey,
      color: getFunnelEntryColor(item),
      payload: typeof rawPayload === "object" && rawPayload != null ? rawPayload : undefined,
      type: legendType,
    };
  });
};
