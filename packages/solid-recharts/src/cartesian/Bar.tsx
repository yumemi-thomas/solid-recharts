// Ported from recharts 3.11.3 src/cartesian/Bar.tsx.
//
// Solid deviations: the RegisterGraphicalItemId and Set* dispatch components become effects that
// add, replace, and remove (the same idiom as <Line>); element-form shapes are dropped; children mount
// next to the bars instead of inside them, so that they survive every change of the rectangles.
import { createEffect, createMemo, createSignal, For, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { noop } from "../util/DataUtils";
import { useAppSelector, useAppStore } from "../state/hooks";
import {
  useActiveTooltipDataKeySelector,
  useActiveTooltipIndexSelector,
} from "../state/sharedSelectors";
import { createSelection } from "../util/createSelection";
import {
  AnimatedItems,
  type AnimationInterpolateFn,
  useAnimationCallbacks,
} from "../animation/AnimatedItems";
import { matchAppend, type AnimationMatchByProp } from "../animation/matchBy";
import type { MutableRef } from "../animation/useAnimationStartSnapshot";
import type { EasingInput } from "../animation/easing";
import { useCartesianChartLayout } from "../context/chartLayoutContext";
import { RegisterGraphicalItemId } from "../context/RegisterGraphicalItemId";
import { SetErrorBarContext } from "../context/ErrorBarContext";
import type { ErrorBarDataItem, ErrorBarDataPointFormatter } from "./ErrorBar";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import {
  getEntryColor,
  getEntryShapeColors,
  getEntryStyleOverrides,
  omitEntrySvgProps,
  type UnthemedColors,
  useUnthemedColors,
} from "../theme/dataEntryStyles";
import { getActiveStyleOverrides, useThemedActiveStyles } from "../theme/activeStyles";
import type { Styles2D } from "../theme/RechartsTheme";
import type { ColorStyles2D } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import {
  useGraphicalItemIdentity,
  useGraphicalItemThemeFill,
} from "../theme/useGraphicalItemIdentity";
import {
  type DataLabelColors,
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  useSeriesLabelThemeResolver,
} from "../theme/labelTheme";
import type { RechartsFill } from "../fill/RechartsFill";
import {
  EntryFillDefinitions,
  FillObjectDefinition,
  getEntryFillId,
  getFillUrl,
  getSeriesFillId,
  hasEntryFillObjects,
  readEntryFill,
  splitFill,
  withEntryFillColor,
} from "../fill/fillDefinitions";
import { TooltipPayloadConfiguration } from "../state/tooltipSlice";
import { SetLegendPayload } from "../state/SetLegendPayload";
import { LegendPayload } from "../component/DefaultLegendContent";
import type { Formatter } from "../component/DefaultTooltipContent";
import {
  useMouseClickItemDispatch,
  useMouseEnterItemDispatch,
  useMouseLeaveItemDispatch,
} from "../context/tooltipContext";
import { useIsPanorama } from "../context/PanoramaContext";
import { useUniqueId } from "../util/useUniqueId";
import { useEffectiveDataKey } from "../util/useEffectiveDataKey";
import { Layer } from "../container/Layer";
import { GraphicalItemClipPath, useNeedsClip } from "./GraphicalItemClipPath";
import type { CellProps } from "../component/Cell";
import { useCells } from "../util/useCells";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import {
  createMouseBoundary,
  createMouseBoundaryGroup,
  withMouseBoundary,
} from "../util/mouseBoundary";
import { pickSvgProps } from "../util/pickSvgProps";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
  type ImplicitLabelListType,
  LabelListFromLabelProp,
  SetLabelListClipArea,
} from "../component/LabelList";
import { selectBarRectangles } from "../state/selectors/barSelectors";
import { BarSettings } from "../state/types/BarSettings";
import { AxisId } from "../state/cartesianAxisSlice";
import { ChartData } from "../state/chartDataSlice";
import {
  AnimationDuration,
  CartesianLayout,
  CartesianViewBoxRequired,
  Coordinate,
  DataKey,
  LegendType,
  ShapeAnimationProps,
  TickItem,
  TooltipType,
  TrapezoidViewBox,
} from "../util/types";
import {
  getBaseValueOfBar,
  getCateCoordinateOfBar,
  getTooltipNameProp,
  getValueByDataKey,
  truncateByDomain,
} from "../util/ChartUtils";
import type { StackSeries } from "../util/stacks/stackTypes";
import { interpolate, isNan, isNotNil, mathSign } from "../util/DataUtils";
import {
  BarRectangle,
  BarShape,
  defaultBarShape,
  MinPointSize,
  minPointSizeCallback,
  type BarRectangleProps,
  type BarRectangleShapeProps,
} from "../util/BarUtils";
import { ActiveShape, ChartOffsetInternal } from "../util/types";
import type { RectangleProps, RectRadius } from "../shape/Rectangle";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { getZIndexFromUnknown } from "../zIndex/getZIndexFromUnknown";
import { ZIndexLayer, type ZIndexable } from "../zIndex/ZIndexLayer";
import {
  type CamelSvgProps,
  svgPropertiesNoEventsFromUnknownKeepCase,
} from "../util/svgPropertiesNoEvents";
import {} from "../state/selectors/tooltipSelectors";
import { BaseAxisWithScale } from "../state/selectors/axisSelectors";
import { StackId } from "../util/ChartUtils";
import { BarStackClipLayer, useStackIdAccessor } from "./BarStack";
import { registerInStore } from "../state/registerInStore";
import { trackData } from "../state/opaque";

const defaultMinPointSize = 0;

type BarRectangleType = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * `id` from a data entry is never spread on rendered elements to avoid duplicate DOM ids.
 * The raw entry, id included, stays available through `payload`.
 */
function spreadableDataEntry(entry: unknown): Record<string, unknown> {
  if (entry != null && typeof entry === "object" && !Array.isArray(entry)) {
    const { id: _id, ...rest }: Record<string, unknown> = { ...entry };
    return rest;
  }
  return {};
}

/** Custom shapes receive the class of a Cell as a plain string, so a structured Solid class is left out. */
function spreadableCell(cell: CellProps | undefined): Record<string, unknown> {
  if (cell == null) {
    return {};
  }
  const { class: cellClass, ...rest } = cell;
  return typeof cellClass === "string" ? { ...rest, class: cellClass } : rest;
}

export interface BarRectangleItem extends Omit<
  RectangleProps,
  | "fill"
  | "stroke"
  | "class"
  | "x"
  | "y"
  | "width"
  | "height"
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onTransitionEnd"
> {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Full-span background rectangle geometry (plot area along the value axis). */
  background?: BarRectangleType;
  /** The bar's value (data-derived; recharts types it `number | [number, number]`). */
  value: unknown;
  payload?: unknown;
  tooltipPosition: Coordinate;
  parentViewBox: CartesianViewBoxRequired;
  stackedBarStart: number | undefined;
  /** Stable pre-filter index within the displayed data slice. */
  originalDataIndex: number;
  /** The color of the entry. A fill object in the props paints the entry with its definition. */
  fill?: string;
  stroke?: string;
  class?: string;
  /** Extra fields from the data row (`...entry` spread in recharts). */
  label?: string;
}

export type BarShapeProps = Omit<BarRectangleItem, "value" | "tooltipPosition"> &
  // v3.9: a function-form custom shape also receives animationElapsedTime / isAnimating /
  // isEntrance while the bar animates (recharts BarShapeProps = BarRectangleItem & ShapeAnimationProps & …).
  ShapeAnimationProps & {
    // value/tooltipPosition are optional here: a bar shape receives them, but the same
    // shape option also renders backgrounds (which omit them — see BarRectangleProps).
    value?: BarRectangleItem["value"];
    tooltipPosition?: BarRectangleItem["tooltipPosition"];
    isActive: boolean;
    index: number;
    /** Fired when the bar's CSS enter/exit transition ends (set during animation). */
    onTransitionEnd?: () => void;
  };

export type BarMouseEvent = (data: BarRectangleItem, index: number, event: MouseEvent) => void;

export type BarTouchEvent = (data: BarRectangleItem, index: number, event: TouchEvent) => void;

export function computeBarRectangles({
  layout,
  barSettings,
  pos,
  offset,
  bandSize,
  xAxis,
  yAxis,
  xAxisTicks,
  yAxisTicks,
  displayedData,
  parentViewBox,
  stackedData,
  stackedMinPointSizeShift,
  stackedDomain,
  cells,
  dataStartIndex = 0,
}: {
  layout: CartesianLayout;
  barSettings: BarSettings;
  pos: { offset: number; size: number };
  offset: ChartOffsetInternal;
  bandSize: number;
  xAxis: BaseAxisWithScale;
  yAxis: BaseAxisWithScale;
  xAxisTicks: TickItem[];
  yAxisTicks: TickItem[];
  displayedData: ChartData;
  parentViewBox: CartesianViewBoxRequired;
  /** Stacked series for this bar (undefined → unstacked [base, value]). */
  stackedData?: StackSeries | undefined;
  /**
   * How far the segments before this one in the same stack were pushed out by their own
   * `minPointSize` inflation, indexed by data index. This segment's whole rectangle gets
   * translated by the same amount so it stays attached to its stack neighbor instead of
   * overlapping it. See {@link selectStackedMinPointSizeShift}.
   */
  stackedMinPointSizeShift?: ReadonlyArray<number> | undefined;
  stackedDomain?: ReadonlyArray<number> | null;
  /** Per-bar <Cell> presentation props, indexed by displayed-data position. */
  cells?: ReadonlyArray<CellProps> | undefined;
  dataStartIndex?: number;
}): ReadonlyArray<BarRectangleItem> | undefined {
  const { dataKey, minPointSize: minPointSizeProp, hasCustomShape } = barSettings;
  const numericAxis = layout === "horizontal" ? yAxis : xAxis;
  const baseValue = getBaseValueOfBar({ numericAxis });
  const stackedBarStart = numericAxis.scale.map(baseValue);
  const getMinPointSize = minPointSizeCallback(minPointSizeProp, defaultMinPointSize);

  return displayedData
    .map((entry, index): BarRectangleItem | null => {
      // Stacked → [start, end] from the stacked data; unstacked → [base, value].
      let value: [unknown, unknown];
      if (stackedData) {
        const untruncated = stackedData[index + dataStartIndex];
        const truncated =
          untruncated != null && stackedDomain != null
            ? truncateByDomain(untruncated, stackedDomain)
            : untruncated;
        value = Array.isArray(truncated) ? [truncated[0], truncated[1]] : [baseValue, undefined];
      } else {
        const resolvedValue = getValueByDataKey(entry, dataKey);
        if (Array.isArray(resolvedValue)) {
          value = [resolvedValue[0], resolvedValue[1]];
        } else {
          value = [baseValue, resolvedValue];
        }
      }
      const minPointSize = getMinPointSize(value[1], index);

      let x: number | null;
      let y: number | null | undefined;
      let width: number;
      let height: number;
      let background: BarRectangleType;

      if (layout === "horizontal") {
        const baseValueScale = yAxis.scale.map(value[0]);
        const currentValueScale = yAxis.scale.map(value[1]);
        if (baseValueScale == null || currentValueScale == null) {
          return null;
        }
        x = getCateCoordinateOfBar({
          axis: xAxis,
          ticks: xAxisTicks,
          bandSize,
          offset: pos.offset,
          entry,
          index,
        });
        y = currentValueScale ?? baseValueScale ?? undefined;
        width = pos.size;
        const computedHeight = baseValueScale - currentValueScale;
        height = isNan(computedHeight) ? 0 : computedHeight;

        if (stackedData) {
          y -= stackedMinPointSizeShift?.[index + dataStartIndex] ?? 0;
        }

        if (Math.abs(minPointSize) > 0 && Math.abs(height) < Math.abs(minPointSize)) {
          const delta =
            mathSign(height || minPointSize) * (Math.abs(minPointSize) - Math.abs(height));
          y -= delta;
          height += delta;
        }
      } else {
        const baseValueScale = xAxis.scale.map(value[0]);
        const currentValueScale = xAxis.scale.map(value[1]);
        if (baseValueScale == null || currentValueScale == null) {
          return null;
        }
        x = baseValueScale;
        const yCoord = getCateCoordinateOfBar({
          axis: yAxis,
          ticks: yAxisTicks,
          bandSize,
          offset: pos.offset,
          entry,
          index,
        });
        if (yCoord == null) {
          return null;
        }
        y = yCoord;
        width = currentValueScale - baseValueScale;
        height = pos.size;

        if (stackedData) {
          x += stackedMinPointSizeShift?.[index + dataStartIndex] ?? 0;
        }

        if (Math.abs(minPointSize) > 0 && Math.abs(width) < Math.abs(minPointSize)) {
          const delta =
            mathSign(width || minPointSize) * (Math.abs(minPointSize) - Math.abs(width));
          width += delta;
        }
      }

      if (
        x == null ||
        y == null ||
        width == null ||
        height == null ||
        (!hasCustomShape && (width === 0 || height === 0))
      ) {
        return null;
      }

      if (layout === "horizontal") {
        background = { x, y: offset.top, width, height: offset.height };
      } else {
        background = { x: offset.left, y, width: offset.width, height };
      }

      const labelValue = getValueByDataKey(entry, "label");
      const label = typeof labelValue === "string" ? labelValue : undefined;

      const item: BarRectangleItem = {
        ...spreadableDataEntry(entry),
        x,
        y,
        width,
        height,
        value: stackedData ? value : value[1],
        payload: entry,
        ...(label != null ? { label } : {}),
        background,
        tooltipPosition: { x: x + width / 2, y: y + height / 2 },
        parentViewBox,
        stackedBarStart: stackedBarStart ?? undefined,
        originalDataIndex: index,
        ...spreadableCell(cells?.[index]),
      };
      return withEntryFillColor(item, entry);
    })
    .filter(isNotNil);
}

/** Per-frame bar growth from the baseline (horizontal → height; vertical → width); t=1 → final. */
// Default per-frame interpolation for Bar rectangles (the `animationInterpolateFn`
// the new AnimatedItems engine drives). Mirrors recharts 3.9 `defaultBarAnimateItems`:
// matched rects tween between prev/next; added rects grow from `stackedBarStart`;
// removed rects shrink back to the baseline before disappearing at t=1.
const defaultBarAnimateItems: AnimationInterpolateFn<BarRectangleItem, CartesianLayout> = (
  items,
  t,
  layout,
) => {
  if (items == null) return [];
  if (t === 1) {
    return items.flatMap((item) => (item.status === "removed" ? [] : [item.next]));
  }
  return items.flatMap((item): BarRectangleItem[] => {
    if (item.status === "removed") {
      if (layout === "horizontal") {
        return [
          {
            ...item.prev,
            height: interpolate(item.prev.height, 0, t),
            y: interpolate(item.prev.y, item.prev.y + item.prev.height, t),
          },
        ];
      }
      return [{ ...item.prev, width: interpolate(item.prev.width, 0, t) }];
    }
    if (item.status === "matched") {
      return [
        {
          ...item.next,
          x: interpolate(item.prev.x, item.next.x, t),
          y: interpolate(item.prev.y, item.next.y, t),
          width: interpolate(item.prev.width, item.next.width, t),
          height: interpolate(item.prev.height, item.next.height, t),
        },
      ];
    }
    // added
    const { next } = item;
    if (layout === "horizontal") {
      return [
        {
          ...next,
          height: interpolate(0, next.height, t),
          y: interpolate(next.stackedBarStart, next.y, t),
        },
      ];
    }
    return [
      {
        ...next,
        width: interpolate(0, next.width, t),
        x: interpolate(next.stackedBarStart, next.x, t),
      },
    ];
  });
};

/** The handlers that dispatch the active item, so they are not adapted like the other events. */
const itemDispatchEvents: ReadonlyArray<string> = ["onMouseEnter", "onMouseLeave", "onClick"];

const defaultLegacyBarBackgroundProps: Pick<Styles2D, "fill"> = {
  fill: "#eee",
};

function BarBackground(props: {
  background: ActiveShape<BarShapeProps, SVGPathElement>;
  data: ReadonlyArray<BarRectangleItem>;
  dataKey: DataKey<unknown> | undefined;
  graphicalItemId: string;
  /** Props of the Bar, for its event handlers. */
  barProps: Omit<BarProps, "data" | "dataKey">;
}): JSX.Element {
  const activeIndex = useActiveTooltipIndexSelector();
  const selected = createSelection(activeIndex);
  const backgroundProps = createMemo(
    () => svgPropertiesNoEventsFromUnknownKeepCase(props.background) ?? {},
  );
  const themedBackgroundProps = useBackwardsCompatibleTheme<Record<string, unknown>>(
    (theme) => theme.barBackground,
    backgroundProps,
    defaultLegacyBarBackgroundProps,
  );
  // Getter args: the hooks read handler/dataKey at event time (fresh, never stale).
  const onMouseEnter = useMouseEnterItemDispatch(
    () => props.barProps.onMouseEnter,
    () => props.dataKey,
    () => props.graphicalItemId,
  );
  const onMouseLeave = useMouseLeaveItemDispatch(() => props.barProps.onMouseLeave);
  const onClick = useMouseClickItemDispatch(
    () => props.barProps.onClick,
    () => props.dataKey,
    () => props.graphicalItemId,
  );

  // `isActive` is left out of this array and read by each rectangle below: otherwise every hover
  // would rebuild the array, and recreate the DOM of all backgrounds.
  const backgroundRects = createMemo<ReadonlyArray<Omit<BarRectangleProps, "isActive">>>(() =>
    props.data.flatMap((entry, i) => {
      const { value: _value, background, tooltipPosition: _tooltipPosition, ...rest } = entry;
      if (background == null) {
        return [];
      }
      return [
        {
          option: props.background,
          parentViewBox: entry.parentViewBox,
          stackedBarStart: entry.stackedBarStart,
          originalDataIndex: entry.originalDataIndex,
          ...omitEntrySvgProps(rest),
          ...themedBackgroundProps(),
          ...background,
          ...backgroundProps(),
          ...adaptEventsOfChild(
            props.barProps,
            () => entry,
            () => entry.originalDataIndex,
            itemDispatchEvents,
          ),
          onMouseEnter: onMouseEnter(entry, entry.originalDataIndex),
          onMouseLeave: onMouseLeave(entry, entry.originalDataIndex),
          onClick: onClick(entry, entry.originalDataIndex),
          dataKey: props.dataKey,
          index: i,
          class: "recharts-bar-background-rectangle",
        },
      ];
    }),
  );

  return (
    <ZIndexLayer zIndex={getZIndexFromUnknown(props.background, DefaultZIndexes.barBackground)}>
      <For each={backgroundRects()}>
        {(barRectangleProps) => (
          <BarRectangle
            {...barRectangleProps}
            isActive={selected[barRectangleProps.originalDataIndex] === true}
          />
        )}
      </For>
    </ZIndexLayer>
  );
}

/**
 * What a rectangle draws: recharts builds it for every rectangle in one map (`BarRectangles`,
 * Bar.tsx:904-993); the port in one memo per frame, and each rectangle reads only its own.
 */
type BarRectangleRow = ShapeAnimationProps & {
  /** SVG props of the Bar, theme included, that every bar inherits. */
  baseProps: Record<string, unknown>;
  /** Removes the theme colors from an entry that has its own colors. */
  entryStyleOverrides: UnthemedColors | undefined;
  entry: BarRectangleItem;
  /** `url(#…)` of the entry's own fill definition. */
  entryPaintFill: string | undefined;
  index: number;
  dataKey: DataKey<unknown> | undefined;
};

/** Follows the precedence of recharts: Bar (theme included), then the entry, then the active styles. */
function getBarShapeProps(
  row: BarRectangleRow,
  activeStyleOverrides?: ColorStyles2D,
): Omit<BarRectangleProps, "option" | "isActive"> {
  return {
    ...row.baseProps,
    ...row.entryStyleOverrides,
    ...row.entry,
    ...(row.entryPaintFill == null ? {} : { fill: row.entryPaintFill }),
    ...activeStyleOverrides,
    index: row.index,
    dataKey: row.dataKey,
    animationElapsedTime: row.animationElapsedTime,
    isAnimating: row.isAnimating,
    isEntrance: row.isEntrance,
  };
}

function BarRectangleNeverActive(props: {
  row: BarRectangleRow;
  shape: ActiveShape<BarShapeProps, SVGPathElement>;
}): JSX.Element {
  // The shape props in one memo: recharts builds the same object on each render (Bar.tsx BarRectangles).
  const shapeProps = createMemo((): BarRectangleShapeProps => ({
    ...getBarShapeProps(props.row),
    isActive: false,
  }));
  return <BarShape option={props.shape} shapeProps={shapeProps()} />;
}

type ActiveBarPredicate = (
  entry: BarRectangleItem,
  dataKey: DataKey<unknown> | undefined,
) => boolean;

function BarRectangleWithActiveState(props: {
  row: BarRectangleRow;
  shape: ActiveShape<BarShapeProps, SVGPathElement>;
  activeBar: Exclude<BarProps["activeBar"], false | undefined>;
  themedActiveStyles: ColorStyles2D | undefined;
  isEntryActive: ActiveBarPredicate;
  isAnotherBarActive: ActiveBarPredicate;
}): JSX.Element {
  // Memos, so that a hover only updates the bars that become active or inactive.
  const isActive = createMemo(() => props.isEntryActive(props.row.entry, props.row.dataKey));
  const isAnotherBarActive = (): boolean =>
    props.isAnotherBarActive(props.row.entry, props.row.dataKey);

  // recharts keeps both in state, set by an effect when `isActive` or `isAnotherBarActive` changes
  // (Bar.tsx:787-811). Here they are derived from them in the same pass, and written by the events
  // that recharts' setters follow (the end of the exit transition, the next frame).
  //
  // An active bar enters the layer at once. It leaves it when its exit transition ends
  // (`handleTransitionEnd`), or when another bar becomes active first. Another active bar only
  // matters to a bar that stayed in the layer, so only such a bar reads it: every other bar would
  // re-run on each move of the active index.
  const [stayInLayer, setStayInLayer] = createSignal<boolean>((stayed = false) => {
    if (isActive()) {
      return true;
    }
    return stayed && !isAnotherBarActive();
  });
  // Inactive (the size it has outside of the layer) until the frame after the bar became active, so that
  // the browser paints the inactive bar in its new layer and the switch runs the CSS transition.
  const [hasMountedActive, setHasMountedActive] = createSignal<boolean>(() => {
    isActive();
    return false;
  });
  createEffect(isActive, (active) => {
    if (!active) {
      return undefined;
    }
    const rafId = requestAnimationFrame(() => {
      setHasMountedActive(true);
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  });

  const isVisuallyActive = createMemo(() => isActive() && hasMountedActive());
  const shouldRenderInLayer = createMemo(() => isActive() || stayInLayer());

  const handleTransitionEnd = (): void => {
    if (!isActive()) {
      setStayInLayer(false);
    }
  };

  const option = (): ActiveShape<BarShapeProps, SVGPathElement> =>
    isActive() && props.activeBar !== true ? props.activeBar : props.shape;

  /*
   * Follows `isVisuallyActive` so that the theme styles change together with the `isActive` prop of the shape.
   *
   * `activeBar={true}` renders the `shape`, so a custom `shape` is a custom active bar too,
   * and it decides on its own how the active state looks like.
   */
  const activeStyleOverrides = (): ColorStyles2D | undefined => {
    if (!isVisuallyActive()) {
      return undefined;
    }
    const activeOption = option();
    return getActiveStyleOverrides(
      activeOption === defaultBarShape ? true : activeOption,
      props.themedActiveStyles,
      props.row.entryPaintFill == null ? props.row.entry : { fill: props.row.entryPaintFill },
    );
  };

  const shapeProps = createMemo((): BarRectangleShapeProps => ({
    ...getBarShapeProps(props.row, activeStyleOverrides()),
    isActive: isVisuallyActive(),
    onTransitionEnd: handleTransitionEnd,
  }));
  const renderRectangle = (): JSX.Element => (
    <BarShape option={option()} shapeProps={shapeProps()} />
  );

  return (
    <>
      <Show when={shouldRenderInLayer()}>
        <ZIndexLayer zIndex={DefaultZIndexes.activeBar}>
          <BarStackClipLayer index={props.row.entry.originalDataIndex}>
            {renderRectangle()}
          </BarStackClipLayer>
        </ZIndexLayer>
      </Show>
      <Show when={!shouldRenderInLayer()}>{renderRectangle()}</Show>
    </>
  );
}

interface BarOwnProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends ZIndexable, ItemEventHandlers<BarRectangleItem> {
  xAxisId?: AxisId;
  yAxisId?: AxisId;
  dataKey?: DataKey<DataPointType, DataValueType>;
  /**
   * The data of this Bar. It wins over the data of the chart.
   * It can have a different number of entries than the chart data, or a different shape.
   */
  data?: ChartData<DataPointType>;
  /** Series name shown in tooltip/legend; falls back to a string dataKey. */
  name?: string | number;
  /** Unit appended to the value in the tooltip. */
  unit?: string | number;
  /** Tooltip entry type (recharts only supports `'none'`). */
  tooltipType?: TooltipType;
  /** Formats this Bar's tooltip value; takes precedence over the Tooltip-level `formatter`. */
  formatter?: Formatter;
  /**
   * The fill of the bars. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient.
   *
   * With a fill object, Recharts renders the definition with a unique ID, in the chart and in the Legend icon.
   * Tooltip and labels use the solid `color` of the fill object.
   * If the fill object has no `color`, the bars keep the theme colors and the definition gets the theme color.
   *
   * A custom `shape` always receives `fill` as a string.
   *
   * @example <Bar fill="blue" />
   * @example <Bar fill={{ definition: pattern(patterns.diagonal) }} />
   * @example <Bar fill={{ color: "blue", definition: linearGradient(gradients.fadeDown) }} />
   */
  fill?: string | RechartsFill;
  fillOpacity?: number | string;
  opacity?: number | string;
  cursor?: string;
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeDasharray?: number | string;
  hide?: boolean;
  stackId?: StackId;
  barSize?: number;
  maxBarSize?: number;
  /**
   * The minimum size of a bar in pixels, or a function of the value that returns it.
   *
   * In stacked bar charts, a segment inflated by minPointSize pushes the segments stacked
   * on top of it outward by the same amount, so segments never overlap. This does mean that
   * a stack with several undersized segments can grow taller (or wider) than the axis domain
   * would otherwise imply.
   */
  minPointSize?: MinPointSize;
  /** Corner radius of each bar (single number or [tl, tr, br, bl]). @defaultValue 0 */
  radius?: RectRadius;
  /** Per-bar labels (via LabelList). @defaultValue false */
  label?: ImplicitLabelListType;
  /**
   * Renders a full-span background per bar (`true`, props object, or render function).
   * @defaultValue false
   */
  background?: ActiveShape<BarShapeProps, SVGPathElement> & { zIndex?: number };
  /** Custom bar shape. @defaultValue Rectangle */
  shape?: ActiveShape<BarShapeProps, SVGPathElement>;
  /** Highlight the active bar (boolean uses default shape). @defaultValue false */
  // `ActiveShape` already includes `boolean`, so no explicit `| boolean` needed.
  activeBar?: ActiveShape<BarShapeProps, SVGPathElement>;
  onAnimationStart?: () => void;
  onAnimationEnd?: () => void;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  /** Custom per-frame interpolation for the bar rectangles (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<BarRectangleItem, CartesianLayout>;
  /** How prev/next rectangles are matched across data updates (v3.9). @defaultValue matchAppend */
  animationMatchBy?: AnimationMatchByProp<BarRectangleItem>;
  id?: string;
  class?: string;
  /** Legend icon type. @defaultValue 'rect' */
  legendType?: LegendType;
  onClick?: BarMouseEvent;
  onMouseEnter?: BarMouseEvent;
  onMouseLeave?: BarMouseEvent;
  onMouseMove?: BarMouseEvent;
  onMouseDown?: BarMouseEvent;
  onMouseUp?: BarMouseEvent;
  onMouseOver?: BarMouseEvent;
  onMouseOut?: BarMouseEvent;
  onTouchStart?: BarTouchEvent;
  onTouchMove?: BarTouchEvent;
  onTouchEnd?: BarTouchEvent;
  /** <Cell> children supplying per-bar fill/stroke/class overrides. */
  children?: JSX.Element;
}

export interface BarProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends
    Omit<
      CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
      keyof BarOwnProps | "ref" | "style" | `on${string}`
    >,
    BarOwnProps<DataPointType, DataValueType> {
  style?: JSX.CSSProperties;
}

export const barDefaultProps = {
  shape: defaultBarShape,
  background: false,
  hide: false,
  isAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 400,
  animationEasing: "ease",
  animationInterpolateFn: defaultBarAnimateItems,
  animationMatchBy: matchAppend,
  minPointSize: defaultMinPointSize,
  legendType: "rect",
  activeBar: false,
  zIndex: DefaultZIndexes.bar,
  xAxisId: 0,
  yAxisId: 0,
} as const;

// Stacked bars carry a [start, end] value, and an error bar sits at the end of the bar.
const barErrorBarFormatter: ErrorBarDataPointFormatter = (entry, dataKey): ErrorBarDataItem => {
  const x = getValueByDataKey(entry, "x");
  const y = getValueByDataKey(entry, "y");
  const value = getValueByDataKey(entry, "value");
  return {
    x: typeof x === "number" ? x : undefined,
    y: typeof y === "number" ? y : undefined,
    value: Array.isArray(value) ? value[1] : value,
    errorVal: getValueByDataKey(entry, dataKey),
  };
};

const themedStyleKeys = [
  "fill",
  "stroke",
  "strokeWidth",
  "strokeOpacity",
  "strokeDasharray",
  "fillOpacity",
] as const;

export const Bar = <DataPointType = Record<string, unknown>, DataValueType = unknown>(
  props: BarProps<DataPointType, DataValueType>,
): JSX.Element => {
  const store = useAppStore();
  // From here on, `fill` is the base color. The fill object only paints the shapes.
  const explicitProps = merge(omit(props, "fill"), {
    get fill(): string | undefined {
      return splitFill(props.fill).color;
    },
  });
  const resolved = resolveDefaultProps(props, barDefaultProps);
  const effectiveDataKey = useEffectiveDataKey(resolved);
  const graphicalItemThemeSelector = useGraphicalItemIdentity(effectiveDataKey, explicitProps);
  const resolveLabelTheme = useSeriesLabelThemeResolver(graphicalItemThemeSelector);
  const unthemedColors = useUnthemedColors(explicitProps);
  const themedActiveStyles = useThemedActiveStyles(graphicalItemThemeSelector, explicitProps);
  const themedProps = useBackwardsCompatibleTheme<ColorStyles2D>(
    graphicalItemThemeSelector,
    () => explicitProps,
    undefined,
  );
  // Compared by value: the registration below reads the styles, and the theme entry depends on
  // the registered items, so a new object for the same styles would register in a loop.
  const styles = createMemo<ColorStyles2D>(
    () => {
      const { fill, stroke, strokeWidth, strokeOpacity, strokeDasharray, fillOpacity } =
        themedProps();
      return { fill, stroke, strokeWidth, strokeOpacity, strokeDasharray, fillOpacity };
    },
    { equals: (a, b) => themedStyleKeys.every((key) => a[key] === b[key]) },
  );
  // On its own, because the settings below report it: a new color must not register the Bar again,
  // that would compute new rectangles and start their animation over.
  const strokeWidth = createMemo(() => styles().strokeWidth);
  const merged = merge(omit(resolved, "dataKey", ...themedStyleKeys), {
    get dataKey() {
      return effectiveDataKey();
    },
    get fill() {
      return styles().fill;
    },
    get stroke() {
      return styles().stroke;
    },
    get strokeWidth() {
      return strokeWidth();
    },
    get strokeOpacity() {
      return styles().strokeOpacity;
    },
    get strokeDasharray() {
      return styles().strokeDasharray;
    },
    get fillOpacity() {
      return styles().fillOpacity;
    },
  });

  // The Bar's own fill object wins. Without one, it paints with the fill object of its theme entry, if there is one.
  const themeFillObject = useGraphicalItemThemeFill(effectiveDataKey, explicitProps);
  const fillObject = createMemo<RechartsFill | undefined>(
    () => splitFill(props.fill).fillObject ?? themeFillObject(),
  );

  const isPanorama = useIsPanorama();
  const id = useUniqueId("recharts-bar", () => props.id);
  const stackId = useStackIdAccessor(() => props.stackId);

  // What every bar inherits from the Bar. The shapes paint with the pattern or gradient.
  const baseProps = createMemo<Record<string, unknown>>(() => {
    const { name, class: barClass } = merged;
    const result = pickSvgProps(merged);
    return {
      // recharts gives the shapes `{ ...props, fill: fillColor }` (Bar.tsx:1459-1461, 914-917): the key is there
      // also when the Bar has no fill.
      fill: merged.fill,
      ...result,
      ...(name == null ? {} : { name: String(name) }),
      ...(barClass == null ? {} : { class: barClass }),
      ...(fillObject() == null ? {} : { fill: getFillUrl(getSeriesFillId(id)) }),
    };
  });

  if (store != null) {
    registerInStore<BarSettings>(
      () => ({
        id,
        type: "bar",
        isPanorama,
        data: trackData(merged.data),
        dataKey: merged.dataKey,
        xAxisId: merged.xAxisId,
        yAxisId: merged.yAxisId,
        zAxisId: 0,
        hide: merged.hide,
        stackId: stackId(),
        barSize: merged.barSize,
        maxBarSize: merged.maxBarSize,
        minPointSize: merged.minPointSize,
        hasCustomShape: merged.shape != null && merged.shape !== defaultBarShape,
        strokeWidth: merged.strokeWidth,
      }),
      {
        add: (next) => store.actions.graphicalItems.addCartesianGraphicalItem(next),
        replace: (prev, next) =>
          store.actions.graphicalItems.replaceCartesianGraphicalItem({ prev, next }),
        remove: (prev) => store.actions.graphicalItems.removeCartesianGraphicalItem(prev),
      },
    );
  }

  // Per-bar <Cell> overrides (collected from children, in data order).
  const cells = useCells(() => props.children);
  const rectangles = useAppSelector((state) => selectBarRectangles(state, id, isPanorama, cells()));

  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => {
    const fill = merged.fill;
    const stroke = merged.stroke;
    const unthemed = unthemedColors();
    return {
      dataDefinedOnItem: undefined,
      getPosition: noop,
      getEntryColor: (entry) => getEntryColor(entry, fill, stroke, unthemed),
      settings: {
        stroke,
        strokeWidth: merged.strokeWidth,
        fill,
        dataKey: merged.dataKey,
        nameKey: undefined,
        name: getTooltipNameProp(merged.name, merged.dataKey),
        hide: merged.hide,
        type: merged.tooltipType,
        color: fill,
        unit: merged.unit,
        formatter: merged.formatter,
        graphicalItemId: id,
      },
    };
  });

  // Item-type tooltip dispatch: hovering/clicking a single rectangle activates the
  // tooltip for this bar (the `item` eventType path — `<Tooltip shared={false}>`).
  // Getter args: the hooks read handler/dataKey at event time (fresh, never stale).
  const onItemEnter = useMouseEnterItemDispatch(
    () => props.onMouseEnter,
    () => merged.dataKey,
    id,
  );
  const onItemLeave = useMouseLeaveItemDispatch(() => props.onMouseLeave);
  const itemBoundaries = createMouseBoundaryGroup();
  const onItemClick = useMouseClickItemDispatch(
    () => props.onClick,
    () => merged.dataKey,
    id,
  );
  // Legend payload entry for this bar.
  // Without the children: reading them would render them.
  const legendProps = omit(merged, "children");
  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() => [
    {
      inactive: merged.hide,
      dataKey: merged.dataKey,
      type: merged.legendType,
      color: merged.fill,
      fill: fillObject(),
      value: getTooltipNameProp(merged.name, merged.dataKey),
      payload: { ...legendProps },
    },
  ]);

  const activeTooltipIndex = useActiveTooltipIndexSelector();
  const selected = createSelection(() => (merged.activeBar ? activeTooltipIndex() : null));
  const activeTooltipDataKey = useActiveTooltipDataKeySelector();
  const isEntryActive: ActiveBarPredicate = (entry, dataKey) =>
    selected[entry.originalDataIndex] === true &&
    (activeTooltipDataKey() == null || activeTooltipDataKey() === dataKey);
  const hasSelection = createMemo(() => activeTooltipIndex() != null, { lazy: true });
  const isAnotherBarActive: ActiveBarPredicate = (entry, dataKey) =>
    hasSelection() && !isEntryActive(entry, dataKey);
  // One LabelList entry per rectangle (its trapezoid viewBox + value/payload),
  // provided to LabelList via context.
  const shouldRenderBars = createMemo(() => !merged.hide && rectangles());
  const labelListEntries = createMemo<ReadonlyArray<CartesianLabelListEntry>>(
    () => {
      const rects = rectangles();
      if (!rects) {
        return [];
      }
      return rects.map((r) => {
        const viewBox: TrapezoidViewBox = {
          x: r.x,
          y: r.y,
          upperWidth: r.width,
          lowerWidth: r.width,
          width: r.width,
          height: r.height,
        };
        return {
          ...viewBox,
          viewBox,
          parentViewBox: r.parentViewBox,
          value: r.value,
          payload: r.payload,
          fill: r.fill,
          // rects skip bars without a size, so the position in rects is not the index of the data entry
          originalDataIndex: r.originalDataIndex,
        };
      });
    },
    { lazy: true },
  );
  // The same color as in Tooltip and Legend.
  const labelColors: DataLabelColors = {
    hasFilledShapes: true,
    getShapeColors: (index) =>
      getEntryShapeColors(
        rectangles()?.[index]?.payload,
        merged.fill,
        merged.stroke,
        unthemedColors(),
      ),
  };

  const layout = useCartesianChartLayout();
  // ErrorBar whiskers are centered on each bar: offset by half the bar's cross size
  // (recharts: vertical → height/2, else width/2). 0 when there are no rectangles.
  const errorBarOffset = (): number => {
    const r0 = rectangles()?.[0];
    if (r0 == null) {
      return 0;
    }
    return layout() === "vertical" ? r0.height / 2 : r0.width / 2;
  };
  const { needClip } = useNeedsClip(
    () => merged.xAxisId,
    () => merged.yAxisId,
  );
  const barClipPath = createMemo(() => (needClip() ? `url(#clipPath-${id})` : undefined));
  // Holds the latest visible rectangles frame so a re-animation (data change)
  // tweens from where the bars currently are. Managed by AnimatedItems via
  // useAnimationStartSnapshot.
  const previousRectanglesRef: MutableRef<ReadonlyArray<BarRectangleItem> | null | undefined> = {
    current: null,
  };
  // Cartesian layout for the interpolation fn (Bar is only horizontal | vertical).
  const cartesianLayout = (): CartesianLayout =>
    layout() === "vertical" ? "vertical" : "horizontal";
  // Labels are hidden while the bars animate.
  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks(
    () => props.onAnimationStart?.(),
    () => props.onAnimationEnd?.(),
  );
  const labelContextEntries = createMemo(() => (isAnimating() ? undefined : labelListEntries()), {
    lazy: true,
  });

  // Gate: render only in a cartesian layout AND when there are rectangles to draw.
  const renderableRects = createMemo<ReadonlyArray<BarRectangleItem> | undefined>(() => {
    const chartLayout = layout();
    if (chartLayout !== "horizontal" && chartLayout !== "vertical") {
      return undefined;
    }
    return shouldRenderBars() || undefined;
  });

  return (
    <>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
      <SetLegendPayload id={id} legendPayload={legendPayload()} />
      <DataLabelThemeContextProvider value={resolveLabelTheme}>
        <DataLabelColorsContextProvider value={labelColors}>
          <SetLabelListClipArea xAxisId={merged.xAxisId} yAxisId={merged.yAxisId}>
            <CartesianLabelListContextProvider value={labelContextEntries}>
              {/* One layer that stays mounted, as in recharts (Bar.tsx:1537-1549): BarImpl returns null inside
                  it when there is nothing to draw, so a custom zIndex keeps its (empty) layer. */}
              <ZIndexLayer zIndex={merged.zIndex}>
                <Show when={renderableRects()}>
                  {(rects) => {
                    const hasEntryFills = createMemo(() =>
                      hasEntryFillObjects(rects().map((rect) => rect.payload)),
                    );
                    return (
                      <Layer
                        id={id}
                        class={merged.class ? `recharts-bar ${merged.class}` : "recharts-bar"}
                      >
                        <Show when={needClip() || fillObject() != null || hasEntryFills()}>
                          <defs>
                            <Show when={needClip()}>
                              <GraphicalItemClipPath
                                clipPathId={id}
                                xAxisId={merged.xAxisId}
                                yAxisId={merged.yAxisId}
                              />
                            </Show>
                            <Show when={fillObject()}>
                              {(seriesFill) => (
                                <FillObjectDefinition
                                  id={getSeriesFillId(id)}
                                  fillObject={seriesFill()}
                                  color={merged.fill}
                                />
                              )}
                            </Show>
                            <Show when={hasEntryFills()}>
                              <EntryFillDefinitions
                                id={id}
                                entries={rects().map((rect) => ({
                                  index: rect.originalDataIndex,
                                  payload: rect.payload,
                                  color: getEntryShapeColors(
                                    rect.payload,
                                    merged.fill,
                                    merged.stroke,
                                    unthemedColors(),
                                  ).fill,
                                }))}
                              />
                            </Show>
                          </defs>
                        </Show>
                        <Layer class="recharts-bar-rectangles" clipPath={barClipPath()}>
                          <Show when={merged.background}>
                            {(background) => (
                              <BarBackground
                                background={background()}
                                data={rects()}
                                dataKey={merged.dataKey}
                                graphicalItemId={id}
                                barProps={props}
                              />
                            )}
                          </Show>
                          <AnimatedItems
                            animationInput={rects()}
                            animationIdPrefix="recharts-bar-"
                            items={rects()}
                            previousItemsRef={previousRectanglesRef}
                            isAnimationActive={merged.isAnimationActive}
                            animationBegin={merged.animationBegin}
                            animationDuration={merged.animationDuration}
                            animationEasing={merged.animationEasing}
                            onAnimationStart={handleAnimationStart}
                            onAnimationEnd={handleAnimationEnd}
                            animationInterpolateFn={merged.animationInterpolateFn}
                            animationMatchBy={merged.animationMatchBy}
                            layout={cartesianLayout()}
                            renderFrame={(frame) => {
                              const rows = createMemo((): ReadonlyArray<BarRectangleRow> => {
                                const { items, animationElapsedTime, isEntrance } = frame();
                                const animating = isAnimating() || animationElapsedTime < 1;
                                const base = baseProps();
                                const colors = unthemedColors();
                                const dataKey = merged.dataKey;
                                return items.map((entry, index) => ({
                                  baseProps: base,
                                  entryStyleOverrides: getEntryStyleOverrides(entry, colors),
                                  entry,
                                  // a data entry with its own fill object paints with its own definition
                                  entryPaintFill:
                                    readEntryFill(entry.payload).fillObject == null
                                      ? undefined
                                      : getFillUrl(getEntryFillId(id, entry.originalDataIndex)),
                                  index,
                                  dataKey,
                                  animationElapsedTime,
                                  isAnimating: animating,
                                  isEntrance,
                                }));
                              });
                              return (
                                <Layer>
                                  {/* Keyed by index: the rectangles are new objects in every frame, and
                                      their elements must stay mounted while they animate (recharts #8064).
                                      Zero-size rectangles stay in the list, they are only collapsed. */}
                                  <For each={rows()} keyed={false}>
                                    {(row) => {
                                      const entry = (): BarRectangleItem => row().entry;
                                      const boundary = createMouseBoundary(
                                        (event: MouseEvent) =>
                                          onItemEnter(entry(), entry().originalDataIndex)(event),
                                        (event: MouseEvent) =>
                                          onItemLeave(entry(), entry().originalDataIndex)(event),
                                        itemBoundaries,
                                      );
                                      const events = createMemo(() =>
                                        withMouseBoundary(
                                          {
                                            ...adaptEventsOfChild(
                                              props,
                                              entry,
                                              () => entry().originalDataIndex,
                                              itemDispatchEvents,
                                            ),
                                            onClick: (event: MouseEvent) =>
                                              onItemClick(
                                                entry(),
                                                entry().originalDataIndex,
                                              )(event),
                                          },
                                          boundary,
                                        ),
                                      );
                                      return (
                                        <BarStackClipLayer
                                          index={row().entry.originalDataIndex}
                                          class="recharts-bar-rectangle"
                                          events={events()}
                                        >
                                          <Show
                                            when={merged.activeBar}
                                            fallback={
                                              <BarRectangleNeverActive
                                                row={row()}
                                                shape={merged.shape}
                                              />
                                            }
                                          >
                                            {(activeBar) => (
                                              <BarRectangleWithActiveState
                                                row={row()}
                                                shape={merged.shape}
                                                activeBar={activeBar()}
                                                themedActiveStyles={themedActiveStyles()}
                                                isEntryActive={isEntryActive}
                                                isAnotherBarActive={isAnotherBarActive}
                                              />
                                            )}
                                          </Show>
                                        </BarStackClipLayer>
                                      );
                                    }}
                                  </For>
                                </Layer>
                              );
                            }}
                          />
                          <LabelListFromLabelProp label={merged.label} />
                          {/* The children (ErrorBar, LabelList) are inside the rectangles' layer, after the
                              labels, as in recharts (Bar.tsx:1110-1112): they mount once there are
                              rectangles, and an ErrorBar then extends the domain. */}
                          <RegisterGraphicalItemId type="bar" id={id}>
                            {() => (
                              <SetErrorBarContext
                                xAxisId={merged.xAxisId}
                                yAxisId={merged.yAxisId}
                                data={rects()}
                                dataPointFormatter={barErrorBarFormatter}
                                errorBarOffset={errorBarOffset()}
                                clipPath={barClipPath()}
                              >
                                {props.children}
                              </SetErrorBarContext>
                            )}
                          </RegisterGraphicalItemId>
                        </Layer>
                      </Layer>
                    );
                  }}
                </Show>
              </ZIndexLayer>
            </CartesianLabelListContextProvider>
          </SetLabelListClipArea>
        </DataLabelColorsContextProvider>
      </DataLabelThemeContextProvider>
    </>
  );
};
