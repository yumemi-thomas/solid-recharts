// Ported from recharts 3.11.3 src/cartesian/Funnel.tsx.
//
// Funnel has no axes: its settings are resolved from props and go straight to the selectors, without
// a registration in the graphical items slice.
//
// Solid deviations: the Set* dispatch components become effects that add, replace, and remove;
// element-form shapes are dropped; children mount next to the trapezoids instead of inside them, so
// that they survive every change of the trapezoids. Values from the data are narrowed with type guards
// where recharts uses `@ts-expect-error`.
import { shallowEqualItems } from "../util/ShallowEqual";
import { createMemo, For, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector } from "../state/hooks";
import { useActiveTooltipIndexSelector } from "../state/sharedSelectors";
import { createSelection } from "../util/createSelection";
import { useUniqueId } from "../util/useUniqueId";
import {
  AnimatedItems,
  useAnimationCallbacks,
  type AnimationInterpolateFn,
} from "../animation/AnimatedItems";
import { matchAppend, type AnimationMatchByProp } from "../animation/matchBy";
import type { MutableRef } from "../animation/useAnimationStartSnapshot";
import { useCartesianChartLayout } from "../context/chartLayoutContext";
import type { EasingInput } from "../animation/easing";
import { Layer } from "../container/Layer";
import { FunnelTrapezoid } from "../util/FunnelUtils";
import type { CellProps } from "../component/Cell";
import type { LegendPayload } from "../component/DefaultLegendContent";
import { useCells } from "../util/useCells";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import {
  createMouseBoundary,
  createMouseBoundaryGroup,
  withMouseBoundary,
} from "../util/mouseBoundary";
import { pickSvgProps } from "../util/pickSvgProps";
import type { CamelSvgProps } from "../util/svgPropertiesNoEvents";
import {
  CartesianLabelListContextProvider,
  LabelListFromLabelProp,
  type CartesianLabelListEntry,
  type ImplicitLabelListType,
} from "../component/LabelList";
import { SetLegendPayload } from "../state/SetLegendPayload";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import type { Formatter } from "../component/DefaultTooltipContent";
import { TooltipPayload, TooltipPayloadConfiguration } from "../state/tooltipSlice";
import {
  useMouseClickItemDispatch,
  useMouseEnterItemDispatch,
  useMouseLeaveItemDispatch,
} from "../context/tooltipContext";
import {
  ActiveShape,
  AnimationDuration,
  CartesianLayout,
  ChartOffsetInternal,
  Coordinate,
  CartesianViewBoxRequired,
  DataKey,
  LegendType,
  ShapeAnimationProps,
  TooltipType,
  TrapezoidViewBox,
} from "../util/types";
import { getPercentValue, interpolate } from "../util/DataUtils";
import { getValueByDataKey } from "../util/ChartUtils";
import { ChartData } from "../state/chartDataSlice";
import {
  type ResolvedFunnelSettings,
  selectFunnelLegend,
  selectFunnelTrapezoids,
} from "../state/selectors/funnelSelectors";
import type { RechartsFill } from "../fill/RechartsFill";
import {
  FillObjectDefinition,
  getEntryFillId,
  getFillUrl,
  getIndexedEntryFillObject,
  splitFill,
  useThemeFillObjects,
} from "../fill/fillDefinitions";
import { type ColorStyles2D, getColorGraphicalItems } from "../theme/themeFill";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { getActiveStyleOverrides } from "../theme/activeStyles";
import { getEntryClassFromUnknown } from "../util/getClassFromUnknown";
import {
  getOwnStyles,
  hasOwnColors,
  useUnthemedColors,
  withoutColors,
} from "../theme/dataEntryStyles";
import {
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  filledShapeLabelColors,
  useIndexedLabelThemeResolver,
} from "../theme/labelTheme";

export type FunnelTrapezoidItem = TrapezoidViewBox & {
  value?: number | string;
  payload?: unknown;
  tooltipPosition: Coordinate;
  name: string;
  labelViewBox: TrapezoidViewBox;
  parentViewBox: CartesianViewBoxRequired;
  val: number | ReadonlyArray<number>;
  tooltipPayload: TooltipPayload;
  /** The color of the entry. A fill object in the props paints the entry with its definition. */
  fill?: string;
  stroke?: string;
  /** The data row's `name` rides through as an SVG attribute on the path. */
  [key: string]: unknown;
};

const getRealWidthHeight = (
  customWidth: number | string | undefined,
  offset: ChartOffsetInternal,
): { realWidth: number; realHeight: number; offsetX: number; offsetY: number } => {
  const { width, height, left, top } = offset;
  return {
    realWidth: getPercentValue(customWidth, width, width),
    realHeight: height,
    offsetX: left,
    offsetY: top,
  };
};

const asNumber = (value: unknown): number => (typeof value === "number" ? value : 0);

/**
 * The color a trapezoid is rendered with: its fill, or its stroke when there is no fill.
 * Tooltip and Legend both report this so they always match the chart.
 */
export function getFunnelEntryColor(entry: unknown): string | undefined {
  if (entry != null && typeof entry === "object") {
    if ("fill" in entry && typeof entry.fill === "string") {
      return entry.fill;
    }
    if ("stroke" in entry && typeof entry.stroke === "string") {
      return entry.stroke;
    }
  }
  return undefined;
}

export function computeFunnelTrapezoids({
  dataKey,
  nameKey,
  displayedData,
  tooltipType,
  lastShapeType,
  reversed,
  offset,
  customWidth,
  graphicalItemId,
}: {
  dataKey: DataKey<unknown> | undefined;
  nameKey: DataKey<unknown> | undefined;
  offset: ChartOffsetInternal;
  displayedData: ReadonlyArray<Record<string, unknown>>;
  tooltipType?: TooltipType;
  lastShapeType?: "triangle" | "rectangle";
  reversed?: boolean;
  customWidth: number | string | undefined;
  graphicalItemId: string;
}): ReadonlyArray<FunnelTrapezoidItem> {
  const { realHeight, realWidth, offsetX, offsetY } = getRealWidthHeight(customWidth, offset);
  const values = displayedData.map((entry) => asNumber(getValueByDataKey(entry, dataKey, 0)));
  const maxValue = Math.max(...values);
  const len = displayedData.length;
  const rowHeight = realHeight / len;
  const parentViewBox: CartesianViewBoxRequired = {
    x: offset.left,
    y: offset.top,
    width: offset.width,
    height: offset.height,
  };

  let trapezoids: ReadonlyArray<FunnelTrapezoidItem> = displayedData.map(
    (entry, i): FunnelTrapezoidItem => {
      const rawVal: unknown = getValueByDataKey(entry, dataKey, 0);
      const name = String(getValueByDataKey(entry, nameKey, i));
      let val = asNumber(Array.isArray(rawVal) ? rawVal[0] : rawVal);
      let nextVal: number;

      if (i !== len - 1) {
        const nextDataValue: unknown = getValueByDataKey(displayedData[i + 1], dataKey, 0);
        if (typeof nextDataValue === "number") {
          nextVal = nextDataValue;
        } else if (Array.isArray(nextDataValue)) {
          val = asNumber(nextDataValue[0]);
          nextVal = asNumber(nextDataValue[1]);
        } else {
          nextVal = 0;
        }
      } else if (Array.isArray(rawVal) && rawVal.length === 2) {
        val = asNumber(rawVal[0]);
        nextVal = asNumber(rawVal[1]);
      } else if (lastShapeType === "rectangle") {
        nextVal = val;
      } else {
        nextVal = 0;
      }

      const x =
        maxValue === 0 ? offsetX : ((maxValue - val) * realWidth) / (2 * maxValue) + offsetX;
      const y = rowHeight * i + offsetY;
      const upperWidth = maxValue === 0 ? 0 : (val / maxValue) * realWidth;
      const lowerWidth = maxValue === 0 ? 0 : (nextVal / maxValue) * realWidth;

      const trapezoidColor = getFunnelEntryColor(entry);
      const tooltipPayload: TooltipPayload = [
        {
          name,
          value: val,
          payload: entry,
          dataKey,
          type: tooltipType,
          graphicalItemId,
          ...(trapezoidColor != null ? { color: trapezoidColor, fill: trapezoidColor } : {}),
        },
      ];
      const tooltipPosition: Coordinate = { x: x + upperWidth / 2, y: y + rowHeight / 2 };
      const trapezoidViewBox: TrapezoidViewBox = {
        x,
        y,
        upperWidth,
        lowerWidth,
        width: Math.max(upperWidth, lowerWidth),
        height: rowHeight,
      };

      return {
        ...trapezoidViewBox,
        name,
        val,
        tooltipPayload,
        tooltipPosition,
        // A data field wins over the computed one with the same name, except for `width`.
        ...entry,
        width: trapezoidViewBox.width,
        payload: entry,
        parentViewBox,
        labelViewBox: trapezoidViewBox,
      };
    },
  );

  if (reversed) {
    trapezoids = trapezoids.map((entry, index): FunnelTrapezoidItem => {
      const reversedViewBox: TrapezoidViewBox = {
        x: entry.x - (entry.lowerWidth - entry.upperWidth) / 2,
        y: entry.y - index * rowHeight + (len - 1 - index) * rowHeight,
        upperWidth: entry.lowerWidth,
        lowerWidth: entry.upperWidth,
        width: Math.max(entry.lowerWidth, entry.upperWidth),
        height: rowHeight,
      };
      return {
        ...entry,
        ...reversedViewBox,
        tooltipPosition: {
          ...entry.tooltipPosition,
          y: entry.y - index * rowHeight + (len - 1 - index) * rowHeight + rowHeight / 2,
        },
        labelViewBox: reversedViewBox,
      };
    });
  }

  return trapezoids;
}

/** Per-trapezoid event handler: `(data, index, event)`, props-first like recharts. */
export type FunnelMouseEvent = (
  data: FunnelTrapezoidItem,
  index: number,
  event: MouseEvent,
) => void;

export type FunnelTouchEvent = (
  data: FunnelTrapezoidItem,
  index: number,
  event: TouchEvent,
) => void;

interface FunnelOwnProps<
  DataPointType = Record<string, unknown>,
  DataValueType = unknown,
> extends ItemEventHandlers<FunnelTrapezoidItem> {
  dataKey?: DataKey<DataPointType, DataValueType>;
  nameKey?: DataKey<DataPointType>;
  data?: ChartData<DataPointType>;
  width?: string | number;
  /**
   * The fill of the trapezoids. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. A fill in a data entry, or in a Cell, wins over this one.
   *
   * With a fill object, Recharts renders the definition of each trapezoid with a unique ID, in the chart and in the Legend icon.
   * Tooltip and labels use the solid `color` of the fill object.
   * If the fill object has no `color`, the trapezoids keep the theme colors and the definition gets the theme color.
   *
   * @defaultValue #808080
   * @example <Funnel fill="blue" />
   * @example <Funnel fill={{ definition: pattern(patterns.dots) }} />
   */
  fill?: string | RechartsFill;
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeDasharray?: number | string;
  fillOpacity?: number | string;
  opacity?: number | string;
  cursor?: string;
  name?: string | number;
  /** The icon of the trapezoids in Legend. `none` leaves them out. @defaultValue 'rect' */
  legendType?: LegendType;
  tooltipType?: TooltipType;
  /** Formats this Funnel's tooltip value; takes precedence over the Tooltip-level `formatter`. */
  formatter?: Formatter;
  lastShapeType?: "triangle" | "rectangle";
  reversed?: boolean;
  hide?: boolean;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  /** Custom per-frame interpolation for the trapezoids (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<FunnelTrapezoidItem, CartesianLayout>;
  /** How prev/next trapezoids are matched across data updates (v3.9). @defaultValue matchAppend */
  animationMatchBy?: AnimationMatchByProp<FunnelTrapezoidItem>;
  onAnimationStart?: () => void;
  onAnimationEnd?: () => void;
  /**
   * Custom trapezoid renderer; replaces the default <Trapezoid>. Supports the
   * function form (called with the item), the object form (partial props merged
   * into the default <Trapezoid>), and the boolean form. During animations the
   * item also carries `animationElapsedTime`, `isAnimating`, and `isEntrance`
   * (v3.9 ShapeAnimationProps). (Element form is N/A — Solid has no cloneElement.)
   */
  shape?: ActiveShape<FunnelTrapezoidItem & ShapeAnimationProps, SVGPathElement>;
  /** Custom renderer for the active (hovered) trapezoid; same forms as `shape`. */
  activeShape?: ActiveShape<FunnelTrapezoidItem & ShapeAnimationProps, SVGPathElement>;
  /** Labels rendered from a `label` prop (in addition to <LabelList> children). */
  label?: ImplicitLabelListType;
  id?: string;
  class?: string;
  /** Per-trapezoid pointer event handlers, `(data, index, event)` props-first. */
  onClick?: FunnelMouseEvent;
  onMouseDown?: FunnelMouseEvent;
  onMouseUp?: FunnelMouseEvent;
  onMouseMove?: FunnelMouseEvent;
  onMouseOver?: FunnelMouseEvent;
  onMouseOut?: FunnelMouseEvent;
  onMouseEnter?: FunnelMouseEvent;
  onMouseLeave?: FunnelMouseEvent;
  onTouchStart?: FunnelTouchEvent;
  onTouchMove?: FunnelTouchEvent;
  onTouchEnd?: FunnelTouchEvent;
  /** <Cell> children supplying per-trapezoid fill/stroke/class overrides. */
  children?: JSX.Element;
}

export interface FunnelProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends
    Omit<
      CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
      keyof FunnelOwnProps | "ref" | "style" | `on${string}`
    >,
    FunnelOwnProps<DataPointType, DataValueType> {
  style?: JSX.CSSProperties;
}

// Default per-frame interpolation for the Funnel trapezoids (the
// `animationInterpolateFn` the new AnimatedItems engine drives). Mirrors recharts
// 3.9 `defaultFunnelAnimateItems`: matched trapezoids tween between prev/next;
// added trapezoids grow from a collapsed center point; removed ones vanish
// immediately (no shrink-out for Funnel).
function omitId(entry: FunnelTrapezoidItem): FunnelTrapezoidItem {
  const rest = { ...entry };
  delete rest.id;
  return rest;
}

const defaultFunnelAnimateItems: AnimationInterpolateFn<FunnelTrapezoidItem, CartesianLayout> = (
  items,
  t,
) => {
  if (items == null) return [];
  if (t === 1) {
    return items.flatMap((item) => (item.status === "removed" ? [] : [item.next]));
  }
  return items.flatMap((item): FunnelTrapezoidItem[] => {
    if (item.status === "removed") return [];
    if (item.status === "matched") {
      return [
        {
          ...item.next,
          x: interpolate(item.prev.x, item.next.x, t),
          y: interpolate(item.prev.y, item.next.y, t),
          upperWidth: interpolate(item.prev.upperWidth, item.next.upperWidth, t),
          lowerWidth: interpolate(item.prev.lowerWidth, item.next.lowerWidth, t),
          height: interpolate(item.prev.height, item.next.height, t),
        },
      ];
    }
    // added
    const { next } = item;
    return [
      {
        ...next,
        x: interpolate(next.x + next.upperWidth / 2, next.x, t),
        y: interpolate(next.y + next.height / 2, next.y, t),
        upperWidth: interpolate(0, next.upperWidth, t),
        lowerWidth: interpolate(0, next.lowerWidth, t),
        height: interpolate(0, next.height, t),
      },
    ];
  });
};

export const funnelDefaultProps = {
  fill: "#808080",
  stroke: "#fff",
  hide: false,
  isAnimationActive: "auto",
  animationBegin: 400,
  animationDuration: 1500,
  animationEasing: "ease",
  animationInterpolateFn: defaultFunnelAnimateItems,
  animationMatchBy: matchAppend,
  lastShapeType: "triangle",
  legendType: "rect",
  nameKey: "name",
  reversed: false,
} as const satisfies Partial<FunnelProps>;

/** The handlers that dispatch the active item, so they are not adapted like the other events. */
const itemDispatchEvents: ReadonlyArray<string> = ["onMouseEnter", "onMouseLeave", "onClick"];

/** All theme styles set to undefined, so that an active theme overrides the legacy default colors of the Funnel. */
const noStyles: Record<keyof ColorStyles2D, undefined> = {
  fill: undefined,
  fillOpacity: undefined,
  stroke: undefined,
  strokeOpacity: undefined,
  strokeWidth: undefined,
  strokeDasharray: undefined,
};

/** The selector merges the data entry with styles and Cell props, and keeps the raw entry in `payload`. */
function getFunnelDataEntry(trapezoid: FunnelTrapezoidItem): unknown {
  const { payload } = trapezoid;
  return payload != null && typeof payload === "object" && "payload" in payload
    ? payload.payload
    : undefined;
}

/**
 * The trapezoid already has the styles of the theme merged in,
 * so its own colors can only be told from the raw data entry and the Cell.
 */
function getOwnColorSource(trapezoid: FunnelTrapezoidItem, cell: CellProps | undefined): unknown {
  return hasOwnColors(cell) ? cell : getFunnelDataEntry(trapezoid);
}

interface FunnelComponent {
  <DataPointType = Record<string, unknown>, DataValueType = unknown>(
    props: FunnelProps<DataPointType, DataValueType>,
  ): JSX.Element;
  (props: FunnelProps<unknown>): JSX.Element;
}

export const Funnel: FunnelComponent = (props: FunnelProps<unknown>): JSX.Element => {
  // From here on, `fill` is the base color. The fill object only paints the shapes.
  const explicitProps = merge(omit(props, "fill"), {
    get fill(): string | undefined {
      return splitFill(props.fill).color;
    },
  });
  const merged = resolveDefaultProps(explicitProps, funnelDefaultProps);
  const id = useUniqueId("recharts-funnel", () => props.id);

  const theme = useRechartsTheme();
  const themeGraphicalItems = createMemo(() => getColorGraphicalItems(theme()?.graphicalItems));

  /*
   * Funnel is per-index: each trapezoid at index `i` picks its styles from
   * graphicalItems[i % graphicalItems.length].
   * If the Funnel sets its own fill or stroke, it drops the theme fill and stroke together
   * so that its colors are not mixed with the theme colors.
   * Other explicit style props merge with the theme field by field.
   */
  const hasExplicitColors = createMemo(() => hasOwnColors(explicitProps));
  const indexedStyles = createMemo<ReadonlyArray<Record<string, unknown>>>(() => {
    const graphicalItems = themeGraphicalItems() ?? [];
    return graphicalItems.map((style) => ({
      // Start without any styles, so that legacy defaults never fill in what the theme leaves out.
      ...noStyles,
      ...getOwnStyles(hasExplicitColors() ? withoutColors(style) : style),
      ...getOwnStyles(explicitProps),
    }));
  });
  const unthemedColors = useUnthemedColors(explicitProps);
  /*
   * The active styles are per-index too, same as `indexedStyles`.
   * The theme active colors go with the theme colors, so a Funnel with its own colors drops them too.
   */
  const indexedActiveStyles = createMemo<ReadonlyArray<ColorStyles2D | undefined>>(() =>
    (themeGraphicalItems() ?? []).map((style) =>
      hasExplicitColors() ? withoutColors(style.active) : style.active,
    ),
  );
  const resolveLabelTheme = useIndexedLabelThemeResolver(themeGraphicalItems);
  const themeFillObjects = useThemeFillObjects();

  const cells = useCells(() => props.children);

  // What every trapezoid inherits from the Funnel.
  const presentationProps = createMemo<Record<string, unknown>>(() => {
    const funnelClass = merged.class;
    // The resolved id rides along to the item event handlers, as in recharts; the shape drops it.
    return { ...pickSvgProps(merged), id, ...(funnelClass == null ? {} : { class: funnelClass }) };
  });

  const funnelSettings = createMemo<ResolvedFunnelSettings>(() => ({
    dataKey: merged.dataKey,
    nameKey: merged.nameKey,
    data: merged.data,
    tooltipType: merged.tooltipType,
    lastShapeType: merged.lastShapeType,
    reversed: merged.reversed,
    customWidth: merged.width,
    cells: cells(),
    presentationProps: presentationProps(),
    indexedStyles: indexedStyles(),
    unthemedColors: indexedStyles().length > 0 ? unthemedColors() : undefined,
    legendType: merged.legendType,
    id,
  }));

  const trapezoids = useAppSelector((state) => selectFunnelTrapezoids(state, funnelSettings()));

  const trapezoidFillObjects = createMemo<ReadonlyArray<RechartsFill | undefined>>(() => {
    const funnelFillObject = splitFill(props.fill).fillObject;
    return (trapezoids() ?? []).map((trapezoid, index) =>
      getIndexedEntryFillObject(
        getFunnelDataEntry(trapezoid),
        index,
        funnelFillObject,
        themeFillObjects(),
        hasExplicitColors(),
      ),
    );
  });

  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => {
    const { name, nameKey } = merged;
    return {
      /*
       * Per-item tooltip payloads, like Pie: each trapezoid carries its resolved color so
       * the tooltip item matches the chart. An explicit `name` prop overrides the per-entry names,
       * but only for entries whose datum does not provide a name through nameKey.
       */
      dataDefinedOnItem: (trapezoids() ?? []).map((trapezoid) =>
        name == null
          ? trapezoid.tooltipPayload
          : trapezoid.tooltipPayload.map((item) =>
              getValueByDataKey(item.payload, nameKey) != null ? item : { ...item, name },
            ),
      ),
      getPosition: (index) => trapezoids()?.[Number(index)]?.tooltipPosition,
      settings: {
        stroke: merged.stroke,
        strokeWidth: merged.strokeWidth,
        fill: merged.fill,
        dataKey: merged.dataKey,
        name,
        nameKey,
        hide: merged.hide,
        type: merged.tooltipType,
        color: merged.fill,
        unit: "", // Funnel does not have unit, why?
        formatter: merged.formatter,
        graphicalItemId: id,
      },
    };
  });

  const legend = useAppSelector((state) => selectFunnelLegend(state, funnelSettings()));
  // The Legend icon paints with the same fill object as its trapezoid.
  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() =>
    (legend() ?? []).map((entry, index) => {
      const fill = trapezoidFillObjects()[index];
      return fill == null ? entry : { ...entry, fill };
    }),
  );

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

  const activeItemIndex = useActiveTooltipIndexSelector();
  // A move changes only the previous and next trapezoids.
  const selected = createSelection(() => (merged.activeShape ? activeItemIndex() : null));

  const layout = useCartesianChartLayout();

  // Holds the latest visible trapezoid frame so a re-animation (data change) tweens
  // from where the trapezoids currently are. Managed by AnimatedItems via
  // useAnimationStartSnapshot.
  const previousTrapezoidsRef: MutableRef<ReadonlyArray<FunnelTrapezoidItem> | null | undefined> = {
    current: null,
  };

  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks(
    () => props.onAnimationStart?.(),
    () => props.onAnimationEnd?.(),
  );

  const layerClass = (): string =>
    merged.class ? `recharts-trapezoids ${merged.class}` : "recharts-trapezoids";

  // Gate: render only in a (defined) cartesian layout AND when there are trapezoids to draw.
  const renderableTrapezoids = createMemo<ReadonlyArray<FunnelTrapezoidItem> | undefined>(() => {
    if (merged.hide || layout() == null) {
      return undefined;
    }
    const items = trapezoids();
    return items != null && items.length > 0 ? items : undefined;
  });

  // The trapezoids with a fill object of their own, found in one pass as recharts maps them (Funnel.tsx:770-783).
  const trapezoidDefinitions = createMemo(
    () => {
      const items = renderableTrapezoids() ?? [];
      return trapezoidFillObjects().flatMap((fillObject, index) =>
        fillObject == null ? [] : [{ index, fillObject, color: items[index]?.fill }],
      );
    },
    { equals: shallowEqualItems },
  );

  const labelListEntries = createMemo<ReadonlyArray<CartesianLabelListEntry> | undefined>(() => {
    // Labels are hidden while the trapezoids animate.
    if (isAnimating()) {
      return undefined;
    }
    return (renderableTrapezoids() ?? []).map((entry) => {
      const viewBox: TrapezoidViewBox = entry.labelViewBox;
      return {
        ...viewBox,
        value: entry.name,
        payload: entry.payload,
        parentViewBox: entry.parentViewBox,
        viewBox,
        fill: entry.fill,
      };
    });
  });

  return (
    <DataLabelThemeContextProvider value={resolveLabelTheme}>
      <DataLabelColorsContextProvider value={filledShapeLabelColors}>
        <CartesianLabelListContextProvider value={labelListEntries}>
          <Show when={renderableTrapezoids()}>
            {(items) => (
              <>
                <SetLegendPayload id={id} legendPayload={legendPayload()} />
                <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
                <Layer class={layerClass()}>
                  <Show when={trapezoidDefinitions().length > 0}>
                    <defs>
                      {/* the trapezoid index is the identity of its definition (Funnel.tsx:770-783) */}
                      <For each={trapezoidDefinitions()} keyed={(definition) => definition.index}>
                        {(definition) => (
                          <FillObjectDefinition
                            id={getEntryFillId(id, definition().index)}
                            fillObject={definition().fillObject}
                            color={definition().color}
                          />
                        )}
                      </For>
                    </defs>
                  </Show>
                  <AnimatedItems
                    animationInput={items()}
                    animationIdPrefix="recharts-funnel-"
                    items={items()}
                    previousItemsRef={previousTrapezoidsRef}
                    isAnimationActive={merged.isAnimationActive}
                    animationBegin={merged.animationBegin}
                    animationDuration={merged.animationDuration}
                    animationEasing={merged.animationEasing}
                    onAnimationStart={handleAnimationStart}
                    onAnimationEnd={handleAnimationEnd}
                    animationInterpolateFn={merged.animationInterpolateFn}
                    animationMatchBy={merged.animationMatchBy}
                    layout={layout() ?? "horizontal"}
                    renderFrame={(frame) => {
                      // What recharts' `FunnelTrapezoids` computes for each trapezoid (Funnel.tsx:460-526), in one
                      // memo per frame: each trapezoid reads only its own.
                      const rows = createMemo(() => {
                        const { items: frameItems, animationElapsedTime, isEntrance } = frame();
                        const animating = isAnimating() || animationElapsedTime < 1;
                        const fillObjects = trapezoidFillObjects();
                        const entryCells = cells();
                        return frameItems.map((entry, index) => ({
                          entry,
                          ownColorSource: getOwnColorSource(entry, entryCells[index]),
                          trapezoidProps: {
                            ...omitId(entry),
                            // A data entry may spell its class `className`, as in recharts.
                            class: getEntryClassFromUnknown(entry),
                            fill:
                              fillObjects[index] == null
                                ? entry.fill
                                : getFillUrl(getEntryFillId(id, index)),
                            animationElapsedTime,
                            isAnimating: animating,
                            isEntrance,
                          },
                        }));
                      });
                      return (
                        <Layer>
                          {/* Keyed by index: the trapezoids are new objects in every frame, and their
                              elements must stay mounted while they animate (recharts #8064). */}
                          <For each={rows()} keyed={false}>
                            {(row, i) => {
                              const entry = (): FunnelTrapezoidItem => row().entry;
                              const boundary = createMouseBoundary(
                                (event: MouseEvent) => onItemEnter(entry(), i)(event),
                                (event: MouseEvent) => onItemLeave(entry(), i)(event),
                                itemBoundaries,
                              );
                              const events = createMemo(() =>
                                withMouseBoundary(
                                  {
                                    ...adaptEventsOfChild(
                                      props,
                                      entry,
                                      () => i,
                                      itemDispatchEvents,
                                    ),
                                    onClick: (event: MouseEvent) => onItemClick(entry(), i)(event),
                                  },
                                  boundary,
                                ),
                              );
                              const isActive = (): boolean => selected[i] === true;
                              // Only an active trapezoid reads the active styles.
                              const activeStyleOverrides = (): ColorStyles2D | undefined => {
                                if (!isActive()) {
                                  return undefined;
                                }
                                const activeStyles = indexedActiveStyles();
                                return activeStyles.length > 0
                                  ? getActiveStyleOverrides(
                                      merged.activeShape,
                                      activeStyles[i % activeStyles.length],
                                      row().ownColorSource,
                                    )
                                  : undefined;
                              };
                              return (
                                <g class="recharts-layer recharts-funnel-trapezoid" {...events()}>
                                  <FunnelTrapezoid
                                    {...row().trapezoidProps}
                                    {...activeStyleOverrides()}
                                    isActive={isActive()}
                                    option={isActive() ? merged.activeShape : merged.shape}
                                  />
                                </g>
                              );
                            }}
                          </For>
                        </Layer>
                      );
                    }}
                  />
                  <LabelListFromLabelProp label={merged.label} />
                </Layer>
              </>
            )}
          </Show>
          {props.children}
        </CartesianLabelListContextProvider>
      </DataLabelColorsContextProvider>
    </DataLabelThemeContextProvider>
  );
};
