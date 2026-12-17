// Ported from recharts 3.11.3 src/polar/RadialBar.tsx.
//
// Solid deviations:
//  - Registration goes through `registerInStore` (matched by id) instead of effect-dispatch components.
//  - Element-form shape / activeShape / background are N/A: Solid has no cloneElement.
//  - The animation starts from the sectors of the selector. The theme and the fill are applied while rendering,
//    so changing them repaints the same elements.
//  - The layer class is `recharts-area`, the same as upstream.
import { createMemo, For, merge, omit, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import { useActiveTooltipIndexSelector } from "../state/sharedSelectors";
import { useUniqueId } from "../util/useUniqueId";
import { useEffectiveDataKey } from "../util/useEffectiveDataKey";
import {
  AnimatedItems,
  useAnimationCallbacks,
  type AnimationInterpolateFn,
} from "../animation/AnimatedItems";
import { matchAppend, type AnimationMatchByProp } from "../animation/matchBy";
import type { MutableRef } from "../animation/useAnimationStartSnapshot";
import { usePolarChartLayout } from "../context/chartLayoutContext";
import type { EasingInput } from "../animation/easing";
import { Layer } from "../container/Layer";
import type { CellProps } from "../component/Cell";
import {
  type ImplicitLabelListType,
  type PolarLabelListEntry,
  PolarLabelListContextProvider,
  LabelListFromLabelProp,
} from "../component/LabelList";
import {
  useMouseClickItemDispatch,
  useMouseEnterItemDispatch,
  useMouseLeaveItemDispatch,
} from "../context/tooltipContext";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import {
  getEntryColor,
  getEntryShapeColors,
  getEntryStyleOverrides,
  omitEntrySvgProps,
  useUnthemedColors,
} from "../theme/dataEntryStyles";
import { getActiveStyleOverrides, useThemedActiveStyles } from "../theme/activeStyles";
import {
  type DataLabelColors,
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  useSeriesLabelThemeResolver,
} from "../theme/labelTheme";
import type { Styles2D } from "../theme/RechartsTheme";
import type { ColorStyles2D } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import {
  useGraphicalItemIdentity,
  useGraphicalItemThemeFill,
} from "../theme/useGraphicalItemIdentity";
import type { LegendPayload } from "../component/DefaultLegendContent";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import {
  createItemMouseBoundaries,
  createMouseBoundaryGroup,
  type MouseBoundaryHandlers,
  withMouseBoundary,
} from "../util/mouseBoundary";
import { pickSvgProps } from "../util/pickSvgProps";
import { resolvePartialDefaultProps } from "../util/resolveDefaultProps";
import { useCells } from "../util/useCells";
import type { Formatter } from "../component/DefaultTooltipContent";
import type { RechartsFill } from "../fill/RechartsFill";
import {
  EntryFillDefinitions,
  FillObjectDefinition,
  getEntryFillId,
  getEntryFillObject,
  getFillUrl,
  getSeriesFillId,
  hasEntryFillObjects,
  readEntryFill,
  splitFill,
  withEntryFillColor,
} from "../fill/fillDefinitions";
import { SetPolarLegendPayload } from "../state/SetLegendPayload";
import { TooltipPayloadConfiguration } from "../state/tooltipSlice";
import { SectorProps } from "../shape/Sector";
import {
  ActiveShape,
  AnimationDuration,
  DataKey,
  LayoutType,
  LegendType,
  PolarLayout,
  PolarViewBoxRequired,
  ShapeAnimationProps,
  TickItem,
  TooltipType,
  WithFillObject,
} from "../util/types";
import { TooltipTriggerInfo } from "../context/tooltipContext";
import { parseCornerRadius, RadialBarSector, RadialBarSectorProps } from "../util/RadialBarUtils";
import { ZIndexLayer, type ZIndexable } from "../zIndex/ZIndexLayer";
import { reuseEqualItems, shallowEqual } from "../util/ShallowEqual";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { getZIndexFromUnknown } from "../zIndex/getZIndexFromUnknown";
import {
  type CamelSvgProps,
  svgPropertiesNoEventsFromUnknownKeepCase,
} from "../util/svgPropertiesNoEvents";
import {
  selectRadialBarLegendPayload,
  selectRadialBarSectors,
} from "../state/selectors/radialBarSelectors";
import { RadialBarSettings } from "../state/types/RadialBarSettings";
import { BaseAxisWithScale } from "../state/selectors/axisSelectors";
import { ChartData } from "../state/chartDataSlice";
import { AxisId } from "../state/cartesianAxisSlice";
import {
  BarPositionPosition,
  getCateCoordinateOfBar,
  getTooltipNameProp,
  getValueByDataKey,
} from "../util/ChartUtils";
import { interpolate, isNumber, mathSign } from "../util/DataUtils";
import type { StackSeries } from "../util/stacks/stackTypes";
import { registerInStore } from "../state/registerInStore";

// Sector props with a string `class` instead of Sector's structured `JSX.ClassValue`: the
// sector props reach a user `shape`/`activeShape` function and the item event handlers, and
// recharts hands those a string `className`.
// Its `fill` is the color of the entry: a fill object paints through its definition.
type StringClassSectorProps = Omit<SectorProps, "class" | "fill"> & {
  class?: string;
  fill?: string;
};

export type RadialBarDataItem = StringClassSectorProps &
  Omit<PolarViewBoxRequired, "clockWise"> &
  TooltipTriggerInfo &
  // v3.9: while animating, each sector carries the animation state so a custom-shape
  // render prop can react to it (forwarded through RadialBarSector → Shape → shape fn).
  ShapeAnimationProps & {
    value?: unknown;
    payload?: unknown;
    background?: StringClassSectorProps;
  };

type RadialBarBackgroundProps = WithFillObject<StringClassSectorProps> & ZIndexable;

// SVG presentation props that the RadialBar passes to every sector, minus the ones it redeclares below.
type RadialBarSvgAttributes = Omit<
  CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
  `on${string}` | "children" | "class" | "id" | "name" | "ref" | "style" | keyof ColorStyles2D
>;

/** Shape/activeShape are what RadialBarUtils consumes; the rest is the component surface. */
export interface RadialBarProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends
    RadialBarSvgAttributes,
    Omit<ColorStyles2D, "fill">,
    ItemEventHandlers<RadialBarDataItem> {
  /**
   * If set a function, the function will be called to render a customized shape.
   * During animations, the function shape also receives `animationElapsedTime`,
   * `isAnimating`, and `isEntrance` (v3.9 {@link ShapeAnimationProps}). By default,
   * renders a sector.
   */
  shape?: ActiveShape<RadialBarSectorProps & ShapeAnimationProps, SVGPathElement>;
  activeShape?: ActiveShape<RadialBarSectorProps, SVGPathElement>;
  angleAxisId?: AxisId;
  radiusAxisId?: AxisId;
  dataKey?: DataKey<DataPointType, DataValueType>;
  stackId?: string | number;
  /**
   * A sector drawn behind each bar. `true` draws it with the `barBackground` styles of the theme,
   * an object adds SVG props (and a `zIndex`), and a function draws a custom background.
   * The background does not take the styles of the data entry.
   */
  background?: ActiveShape<RadialBarSectorProps, SVGPathElement> | RadialBarBackgroundProps;
  /** Per-sector labels (via the polar LabelList). @defaultValue false */
  label?: ImplicitLabelListType;
  barSize?: number;
  /**
   * The minimum angle of each non-zero bar.
   * @defaultValue 0
   */
  minAngle?: number;
  minPointSize?: number;
  maxBarSize?: number;
  cornerRadius?: string | number;
  forceCornerRadius?: boolean;
  cornerIsExternal?: boolean;
  name?: string | number;
  /**
   * The fill of the sectors. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. A `fill` in the data, or on a `Cell`, wins over it.
   *
   * @since 3.11 accepts a fill object
   */
  fill?: string | RechartsFill;
  style?: JSX.CSSProperties;
  legendType?: LegendType;
  tooltipType?: TooltipType;
  /** Formats this RadialBar's tooltip value; takes precedence over the Tooltip-level `formatter`. */
  formatter?: Formatter;
  hide?: boolean;
  onAnimationStart?: () => void;
  onAnimationEnd?: () => void;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  /** Custom per-frame interpolation for the sectors (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<RadialBarDataItem, PolarLayout>;
  /** How prev/next sectors are matched across data updates (v3.9). @defaultValue matchAppend */
  animationMatchBy?: AnimationMatchByProp<RadialBarDataItem>;
  /**
   * Z-Index of this component and its children; the higher, the more on top.
   * @defaultValue 300 (DefaultZIndexes.bar)
   */
  zIndex?: number;
  id?: string;
  class?: string;
  /** User pointer handlers, forwarded to each sector's wrapping <Layer>. */
  onMouseEnter?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onMouseLeave?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onClick?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onMouseDown?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onMouseUp?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onMouseMove?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onMouseOver?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onMouseOut?: (data: RadialBarDataItem, index: number, event: MouseEvent) => void;
  onTouchStart?: (data: RadialBarDataItem, index: number, event: TouchEvent) => void;
  onTouchMove?: (data: RadialBarDataItem, index: number, event: TouchEvent) => void;
  onTouchEnd?: (data: RadialBarDataItem, index: number, event: TouchEvent) => void;
  /** <Cell> children supplying per-sector fill/stroke/class overrides. */
  children?: JSX.Element;
}

// Default per-frame interpolation for RadialBar sectors (the `animationInterpolateFn`
// the new AnimatedItems engine drives). Mirrors recharts 3.9
// `defaultRadialBarAnimateItems`: matched sectors tween startAngle/endAngle between
// prev/next; added sectors sweep endAngle from startAngle to final; removed sectors
// drop immediately. t=1 → final (removed dropped).
const defaultRadialBarAnimateItems: AnimationInterpolateFn<RadialBarDataItem, PolarLayout> = (
  items,
  animationElapsedTime,
) => {
  if (items == null) return [];
  if (animationElapsedTime === 1) {
    return items.flatMap((item) => (item.status === "removed" ? [] : [item.next]));
  }
  return items.flatMap((item): RadialBarDataItem[] => {
    if (item.status === "removed") return [];
    if (item.status === "matched") {
      return [
        {
          ...item.next,
          startAngle: interpolate(item.prev.startAngle, item.next.startAngle, animationElapsedTime),
          endAngle: interpolate(item.prev.endAngle, item.next.endAngle, animationElapsedTime),
        },
      ];
    }
    // added
    return [
      {
        ...item.next,
        endAngle: interpolate(item.next.startAngle, item.next.endAngle, animationElapsedTime),
      },
    ];
  });
};

const itemDispatchEvents: ReadonlyArray<string> = ["onMouseEnter", "onMouseLeave", "onClick"];

const defaultLegacyBarBackgroundProps: Pick<Styles2D, "fill"> = {
  fill: "#eee",
};

/** A background sector: the props recharts gives its `RadialBarSector`. */
interface BackgroundSectorRow {
  props: RadialBarSectorProps;
  /** The handlers, called with the entry and its index: new functions on each computation. */
  events: Record<string, (event: Event) => void>;
  option: Parameters<typeof RadialBarSector>[0]["option"];
}

/** The handlers read the handler and the entry when the event fires: the same keys call the same handlers. */
const sameBackgroundSector = (a: BackgroundSectorRow, b: BackgroundSectorRow): boolean =>
  a.option === b.option &&
  shallowEqual(a.props, b.props) &&
  shallowEqual(Object.keys(a.events), Object.keys(b.events));

function RadialBarBackground(props: {
  sectors: ReadonlyArray<RadialBarDataItem>;
  background: NonNullable<RadialBarProps["background"]>;
  cornerRadius: string | number | undefined;
  /** Props of the RadialBar, for its event handlers. */
  radialBarProps: object;
}): JSX.Element {
  const backgroundProps = createMemo(
    () => svgPropertiesNoEventsFromUnknownKeepCase(props.background) ?? {},
  );
  // The theme (or the legacy fill), with the explicit background props on top.
  const themedBackgroundProps = useBackwardsCompatibleTheme<object>(
    (theme) => theme.barBackground,
    backgroundProps,
    defaultLegacyBarBackgroundProps,
  );
  const backgroundClass = (): string => {
    const background = props.background;
    const userClass =
      typeof background === "object" && typeof background.class === "string"
        ? background.class
        : undefined;
    return userClass == null
      ? "recharts-radial-bar-background-sector"
      : `recharts-radial-bar-background-sector ${userClass}`;
  };

  // recharts maps the sectors in one render and skips those without a background (RadialBar.tsx:707-743); so does
  // this memo, and each row is one sector.
  const rows = createMemo<ReadonlyArray<BackgroundSectorRow>>((previous) => {
    const cornerRadius = parseCornerRadius(props.cornerRadius);
    const themed = themedBackgroundProps();
    const explicit = backgroundProps();
    const sectorClass = backgroundClass();
    const customBackground = typeof props.background === "function" ? props.background : undefined;
    const next = props.sectors.flatMap((entry, index): BackgroundSectorRow[] => {
      const { value: _value, background, ...rest } = entry;
      if (background == null) {
        return [];
      }
      const { cx, cy, innerRadius, outerRadius, startAngle, endAngle } = rest;
      return [
        {
          props: {
            cx,
            cy,
            innerRadius,
            outerRadius,
            startAngle,
            endAngle,
            cornerRadius,
            ...omitEntrySvgProps(rest),
            ...themed,
            ...background,
            ...explicit,
            index,
            class: sectorClass,
            isActive: false,
          },
          events: adaptEventsOfChild(
            props.radialBarProps,
            () => entry,
            () => index,
            [],
          ),
          // A custom function draws the background; `true` and objects draw the default sector
          option: customBackground ?? background,
        },
      ];
    });
    return reuseEqualItems(previous, next, sameBackgroundSector);
  });

  return (
    <ZIndexLayer zIndex={getZIndexFromUnknown(props.background, DefaultZIndexes.barBackground)}>
      {/* By position, as the port drew them before. recharts keys them by their geometry
          (`background-${cx}-${cy}-…-${i}`, RadialBar.tsx:738-739), which makes React draw every sector
          again on a resize; the port updates them. */}
      <For each={rows()} keyed={false}>
        {(row) => <RadialBarSector {...row().props} {...row().events} option={row().option} />}
      </For>
    </ZIndexLayer>
  );
}

// recharts calls truncateByDomain with a @ts-expect-error (the domain can be
// categorical and the stack tuple isn't a full SeriesPoint); the port mirrors
// truncateByDomain's clamping inline on the narrowed two-number domain and passes
// the tuple through untouched otherwise (truncateByDomain does the same).
function truncateStackedValue(
  stackedValue: { 0: number; 1: number },
  domain: ReadonlyArray<unknown> | null,
): ReadonlyArray<unknown> {
  const result: [number, number] = [stackedValue[0], stackedValue[1]];
  if (domain == null || domain.length !== 2 || !isNumber(domain[0]) || !isNumber(domain[1])) {
    return result;
  }
  const minValue = Math.min(domain[0], domain[1]);
  const maxValue = Math.max(domain[0], domain[1]);
  if (!isNumber(result[0]) || result[0] < minValue) {
    result[0] = minValue;
  }
  if (!isNumber(result[1]) || result[1] > maxValue) {
    result[1] = maxValue;
  }
  if (result[0] > maxValue) {
    result[0] = maxValue;
  }
  if (result[1] < minValue) {
    result[1] = minValue;
  }
  return result;
}

/** What a sector draws, without its active state. */
type RadialBarSectorRow = ShapeAnimationProps & {
  entry: RadialBarDataItem;
  index: number;
  baseProps: Record<string, unknown>;
  cornerRadius: ReturnType<typeof parseCornerRadius>;
  entryStyleOverrides: ReturnType<typeof getEntryStyleOverrides>;
  paintFill: string | undefined;
};

/** All the props of a <Cell>. Its class must be a string, because it reaches user functions. */
function getCellSectorProps(cell: CellProps | undefined): StringClassSectorProps {
  if (cell == null) {
    return {};
  }
  const { class: cellClass, ...rest }: Record<string, unknown> = { ...cell };
  return typeof cellClass === "string" ? { ...rest, class: cellClass } : rest;
}

export function computeRadialBarDataItems({
  displayedData,
  dataKey,
  baseValue,
  layout,
  radiusAxis,
  radiusAxisTicks,
  bandSize,
  pos,
  angleAxis,
  angleAxisTicks,
  minAngle,
  minPointSize,
  cx,
  cy,
  startAngle: rootStartAngle,
  endAngle: rootEndAngle,
  cells,
  stackedData,
  stackedDomain,
  dataStartIndex,
}: {
  displayedData: ChartData;
  /** This item's d3 stack series when it participates in a stackId group. */
  stackedData: StackSeries | undefined;
  dataStartIndex: number;
  stackedDomain: ReadonlyArray<unknown> | null;
  /** Per-sector <Cell> presentation props, indexed by data position. */
  cells?: ReadonlyArray<CellProps> | undefined;
  dataKey: DataKey<unknown> | undefined;
  // recharts types this `number | unknown` (== `unknown`); the base value can be a
  // number or a categorical value depending on the axis.
  baseValue: unknown;
  layout: LayoutType;
  radiusAxis: BaseAxisWithScale;
  radiusAxisTicks: ReadonlyArray<TickItem> | undefined;
  bandSize: number;
  pos: BarPositionPosition;
  angleAxis: BaseAxisWithScale;
  minAngle: number;
  minPointSize: number;
  cx: number;
  cy: number;
  angleAxisTicks: ReadonlyArray<TickItem> | undefined;
  startAngle: number;
  endAngle: number;
}): ReadonlyArray<RadialBarDataItem> {
  if (angleAxisTicks == null || radiusAxisTicks == null) {
    return [];
  }
  const angleTicks = angleAxisTicks;
  const radiusTicks = radiusAxisTicks;

  return displayedData.map((entry: unknown, index: number): RadialBarDataItem => {
    const stackedValue = stackedData?.[dataStartIndex + index];
    const raw: unknown = getValueByDataKey(entry, dataKey);
    const value: ReadonlyArray<unknown> =
      stackedValue != null
        ? truncateStackedValue(stackedValue, stackedDomain)
        : Array.isArray(raw)
          ? raw
          : [baseValue, raw];

    let innerRadius: number | undefined;
    let outerRadius: number | undefined;
    let startAngle: number | undefined;
    let endAngle: number | undefined;
    let background: StringClassSectorProps | undefined;

    if (layout === "radial") {
      startAngle = angleAxis.scale.map(value[0]) ?? rootStartAngle;
      const valueAngle = angleAxis.scale.map(value[1]);
      endAngle = valueAngle ?? startAngle;
      innerRadius =
        getCateCoordinateOfBar({
          axis: radiusAxis,
          ticks: radiusTicks,
          bandSize,
          offset: pos.offset,
          entry,
          index,
        }) ?? undefined;
      if (innerRadius != null && endAngle != null && startAngle != null) {
        outerRadius = innerRadius + pos.size;
        let deltaAngle = endAngle - startAngle;
        if (
          valueAngle != null &&
          Math.abs(minPointSize) > 0 &&
          Math.abs(deltaAngle) < Math.abs(minPointSize)
        ) {
          const delta =
            mathSign(deltaAngle || minPointSize) * (Math.abs(minPointSize) - Math.abs(deltaAngle));
          endAngle += delta;
          deltaAngle = endAngle - startAngle;
        }
        // Zero-value bars are excluded so a truly empty bar never gets an artificial sliver.
        // Like minPointSize above, this expands each bar independently, so a stacked bar's
        // expansion can overlap into its neighbor's range.
        if (
          Math.abs(minAngle) > 0 &&
          deltaAngle !== 0 &&
          Math.abs(deltaAngle) < Math.abs(minAngle)
        ) {
          endAngle += mathSign(deltaAngle) * (Math.abs(minAngle) - Math.abs(deltaAngle));
        }
        background = {
          cx,
          cy,
          innerRadius,
          outerRadius,
          startAngle: rootStartAngle,
          endAngle: rootEndAngle,
        };
      }
    } else {
      innerRadius = radiusAxis.scale.map(value[0]);
      outerRadius = radiusAxis.scale.map(value[1]);
      startAngle =
        getCateCoordinateOfBar({
          axis: angleAxis,
          ticks: angleTicks,
          bandSize,
          offset: pos.offset,
          entry,
          index,
        }) ?? undefined;
      if (innerRadius != null && outerRadius != null && startAngle != null) {
        endAngle = startAngle + pos.size;
        const deltaRadius = outerRadius - innerRadius;
        if (Math.abs(minPointSize) > 0 && Math.abs(deltaRadius) < Math.abs(minPointSize)) {
          const delta =
            mathSign(deltaRadius || minPointSize) *
            (Math.abs(minPointSize) - Math.abs(deltaRadius));
          outerRadius += delta;
        }
      }
    }

    // `id` from a data entry is never spread on rendered elements to avoid duplicate DOM ids.
    // The raw entry, id included, stays available through `payload`.
    const entryWithoutId: Record<string, unknown> =
      typeof entry === "object" && entry != null && !Array.isArray(entry) ? { ...entry } : {};
    delete entryWithoutId.id;
    const cell = cells?.[index];

    return withEntryFillColor<RadialBarDataItem>(
      {
        ...entryWithoutId,
        ...(background == null ? undefined : { background }),
        payload: entry,
        // A stacked item reports the [start, end] tuple, a plain one the value.
        value: stackedValue != null ? value : value[1],
        cx,
        cy,
        // Sector renders nothing for a collapsed geometry, so a missing coordinate counts as 0.
        innerRadius: innerRadius ?? 0,
        outerRadius: outerRadius ?? 0,
        startAngle: startAngle ?? 0,
        endAngle: endAngle ?? 0,
        ...getCellSectorProps(cell),
      },
      entry,
    );
  });
}

export const radialBarDefaultProps = {
  angleAxisId: 0,
  radiusAxisId: 0,
  cornerRadius: 0,
  cornerIsExternal: false,
  forceCornerRadius: false,
  hide: false,
  isAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 1500,
  animationEasing: "ease",
  animationInterpolateFn: defaultRadialBarAnimateItems,
  animationMatchBy: matchAppend,
  background: false,
  legendType: "rect",
  minAngle: 0,
  minPointSize: 0,
  label: false,
  zIndex: DefaultZIndexes.bar,
} as const satisfies Partial<RadialBarProps>;

const themedStyleKeys = [
  "stroke",
  "strokeWidth",
  "strokeOpacity",
  "strokeDasharray",
  "fillOpacity",
] as const;

export function RadialBar<DataPointType = Record<string, unknown>, DataValueType = unknown>(
  props: RadialBarProps<DataPointType, DataValueType>,
): JSX.Element {
  const store = useAppStore();
  // From here on, `fill` is the base color. The fill object only paints the shapes.
  const explicitProps: ColorStyles2D = {
    get fill() {
      return splitFill(props.fill).color;
    },
    get fillOpacity() {
      return props.fillOpacity;
    },
    get stroke() {
      return props.stroke;
    },
    get strokeOpacity() {
      return props.strokeOpacity;
    },
    get strokeWidth() {
      return props.strokeWidth;
    },
    get strokeDasharray() {
      return props.strokeDasharray;
    },
  };
  // `merge` alone lets an explicit `undefined` win over a default.
  const resolved = merge(
    radialBarDefaultProps,
    omit(props, "fill"),
    resolvePartialDefaultProps<object>(props, radialBarDefaultProps),
  );
  const effectiveDataKey = useEffectiveDataKey(resolved);
  const graphicalItemThemeSelector = useGraphicalItemIdentity(effectiveDataKey, explicitProps);
  const resolveLabelTheme = useSeriesLabelThemeResolver(graphicalItemThemeSelector);
  const unthemedColors = useUnthemedColors(explicitProps);
  const themedActiveStyles = useThemedActiveStyles(graphicalItemThemeSelector, explicitProps);
  const styles = useBackwardsCompatibleTheme<ColorStyles2D>(
    graphicalItemThemeSelector,
    () => explicitProps,
    undefined,
  );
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
      return styles().strokeWidth;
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
  // The RadialBar's own fill object wins. Without one, it paints with the fill object of its theme entry.
  const themeFillObject = useGraphicalItemThemeFill(effectiveDataKey, explicitProps);
  const fillObject = createMemo<RechartsFill | undefined>(
    () => splitFill(props.fill).fillObject ?? themeFillObject(),
  );
  const id = useUniqueId("recharts-radialBar", () => props.id);

  const settings = (): RadialBarSettings => ({
    id,
    type: "radialBar",
    data: undefined,
    dataKey: merged.dataKey,
    hide: merged.hide,
    angleAxisId: merged.angleAxisId,
    radiusAxisId: merged.radiusAxisId,
    stackId: merged.stackId == null ? undefined : String(merged.stackId),
    barSize: merged.barSize,
    minAngle: merged.minAngle,
    minPointSize: merged.minPointSize,
    maxBarSize: merged.maxBarSize,
  });

  if (store != null) {
    registerInStore<RadialBarSettings>(() => settings(), {
      add: (next) => store.actions.graphicalItems.addPolarGraphicalItem(next),
      replace: (prev, next) =>
        store.actions.graphicalItems.replacePolarGraphicalItem({ prev, next }),
      remove: (prev) => store.actions.graphicalItems.removePolarGraphicalItem(prev),
    });
  }

  // Per-sector <Cell> overrides (collected from children, in data order).
  const cells = useCells(() => props.children);
  // Reads the registered settings: a changed prop reaches the store one step later, and looking up the
  // new settings before that finds no sectors, which would unmount the shapes.
  const sectors = useAppSelector((state) => {
    const current =
      state.graphicalItems.polarItems.find(
        (item): item is RadialBarSettings => item.type === "radialBar" && item.id === id,
      ) ?? settings();
    return selectRadialBarSectors(
      state,
      current.radiusAxisId,
      current.angleAxisId,
      current,
      cells(),
    );
  });

  const visibleSectors = (): ReadonlyArray<RadialBarDataItem> | null => {
    const s = sectors();
    return !merged.hide && s != null && s.length > 0 ? s : null;
  };

  // What every sector inherits from the RadialBar. The shapes paint with the pattern or gradient.
  const baseProps = createMemo<Record<string, unknown>>(() => {
    const svgProps = pickSvgProps(merged);
    return fillObject() == null ? svgProps : { ...svgProps, fill: getFillUrl(getSeriesFillId(id)) };
  });

  // recharts uses "recharts-area" as the radial-bar layer class (a quirk).
  const layerClass = (): string =>
    ["recharts-area", merged.class].filter((c): c is string => Boolean(c)).join(" ");

  // The sector's class travels in the props handed to a user `shape`/`activeShape` function
  // (recharts: `className: \`recharts-radial-bar-sector ${entry.className}\``,
  // src/polar/RadialBar.tsx:172), so it is a string rather than a structured value.
  const sectorClass = (entryClass: string | undefined): string =>
    entryClass == null || entryClass === ""
      ? "recharts-radial-bar-sector"
      : `recharts-radial-bar-sector ${entryClass}`;

  // The tooltip data are the sectors, so an entry here already includes the props of its Cell.
  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => {
    const { fill, stroke } = merged;
    const unthemed = unthemedColors();
    return {
      dataDefinedOnItem: sectors(),
      getPosition: () => undefined,
      getEntryColor: (sector) => getEntryColor(sector, fill, stroke, unthemed),
      settings: {
        graphicalItemId: id,
        stroke,
        strokeWidth: merged.strokeWidth,
        fill,
        nameKey: undefined,
        dataKey: merged.dataKey,
        name: getTooltipNameProp(merged.name, merged.dataKey),
        hide: merged.hide,
        type: merged.tooltipType,
        color: fill,
        unit: "",
        formatter: merged.formatter,
      },
    };
  });

  // RadialBar has one legend item per data entry, so each item shows the color its own sector renders with.
  const legendEntries = useAppSelector((state) =>
    selectRadialBarLegendPayload(state, merged.legendType),
  );
  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() =>
    (legendEntries() ?? []).map((entry, index) => {
      const payload = { ...entry.payload, ...getCellSectorProps(cells()[index]) };
      return {
        ...entry,
        color: getEntryColor(payload, merged.fill, merged.stroke, unthemedColors()),
        fill: getEntryFillObject(payload, fillObject()),
      };
    }),
  );

  const polarLayout = usePolarChartLayout();
  // Holds the latest visible sectors frame so a re-animation (data change) tweens
  // from where the sectors currently are. Managed by AnimatedItems via
  // useAnimationStartSnapshot.
  const previousSectorsRef: MutableRef<ReadonlyArray<RadialBarDataItem> | null | undefined> = {
    current: null,
  };
  // Labels are hidden while the sectors animate (recharts' showLabels={!isAnimating}).
  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks(
    () => props.onAnimationStart?.(),
    () => props.onAnimationEnd?.(),
  );

  // User pointer handlers are forwarded to each sector's wrapping <Layer>: the
  // mouse handlers wrap into the tooltip-item dispatch (called props-first), and
  // the touch handlers are plain per-sector callbacks. mouseenter does NOT bubble,
  // so the handler must sit on the same element the pointer enters — here the g.
  // Getter args: the hooks read handler/dataKey at event time (fresh, never stale).
  const onItemEnter = useMouseEnterItemDispatch<RadialBarDataItem>(
    () => props.onMouseEnter,
    () => merged.dataKey,
    id,
  );
  const onItemLeave = useMouseLeaveItemDispatch<RadialBarDataItem>(() => props.onMouseLeave);
  const itemBoundaries = createMouseBoundaryGroup();
  const onItemClick = useMouseClickItemDispatch<RadialBarDataItem>(
    () => props.onClick,
    () => merged.dataKey,
    id,
  );

  // Active-sector tracking drives `activeShape` (the hovered sector renders with the activeShape option
  // instead of the regular shape). recharts: `isActive = Boolean(activeShape && activeIndex === String(i))`
  // (RadialBar.tsx:225), so a falsy `activeShape={false}` never marks a sector active.
  const activeIndex = useActiveTooltipIndexSelector();

  const labelListEntries = createMemo<ReadonlyArray<PolarLabelListEntry> | undefined>(
    () =>
      isAnimating()
        ? undefined
        : visibleSectors()?.map((sector) => ({
            value: sector.value,
            payload: sector.payload,
            parentViewBox: undefined,
            clockWise: false,
            viewBox: {
              cx: sector.cx,
              cy: sector.cy,
              innerRadius: sector.innerRadius,
              outerRadius: sector.outerRadius,
              startAngle: sector.startAngle,
              endAngle: sector.endAngle,
              clockWise: false,
            },
            fill: sector.fill,
          })),
    { lazy: true },
  );
  // The same color as in Tooltip and Legend.
  const labelColors: DataLabelColors = {
    hasFilledShapes: true,
    getShapeColors: (index) =>
      getEntryShapeColors(sectors()?.[index], merged.fill, merged.stroke, unthemedColors()),
  };

  /** A sector, as recharts' `RadialBarSectors` draws it (RadialBar.tsx:224-262). */
  const RadialBarSectorElement = (sector: {
    row: RadialBarSectorRow;
    active: boolean;
    boundary: MouseBoundaryHandlers<MouseEvent>;
  }): JSX.Element => {
    // Keyed by its index, so the index of a sector does not change; the boundary belongs to the sector.
    const index = untrack(() => sector.row.index);
    const boundary = untrack(() => sector.boundary);
    const entry = (): RadialBarDataItem => sector.row.entry;
    const events = createMemo(() =>
      withMouseBoundary(
        {
          ...adaptEventsOfChild(props, entry, () => index, itemDispatchEvents),
          onClick: (event: MouseEvent) => onItemClick(entry(), index)(event),
        },
        boundary,
      ),
    );
    const sectorProps = createMemo<RadialBarSectorProps>(() => ({
      ...sector.row.baseProps,
      cornerRadius: sector.row.cornerRadius,
      ...sector.row.entryStyleOverrides,
      ...entry(),
      ...(sector.row.paintFill == null ? undefined : { fill: sector.row.paintFill }),
      ...(sector.active
        ? getActiveStyleOverrides(merged.activeShape, themedActiveStyles(), entry())
        : undefined),
      ...events(),
      class: sectorClass(entry().class),
      forceCornerRadius: merged.forceCornerRadius,
      cornerIsExternal: merged.cornerIsExternal,
      animationElapsedTime: sector.row.animationElapsedTime,
      isAnimating: sector.row.isAnimating,
      isEntrance: sector.row.isEntrance,
      isActive: sector.active,
      index,
    }));
    return (
      <RadialBarSector
        {...sectorProps()}
        option={sector.active ? merged.activeShape : merged.shape}
      />
    );
  };

  return (
    <>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
      <SetPolarLegendPayload id={id} legendPayload={legendPayload()} />
      <Show when={visibleSectors()}>
        {(secs) => {
          const hasEntryFills = createMemo(() =>
            hasEntryFillObjects(secs().map((sector) => sector.payload)),
          );
          return (
            // The Layer must be the only child of the ZIndexLayer: a Portal appends several dynamic
            // siblings instead of reconciling them.
            <ZIndexLayer zIndex={merged.zIndex}>
              <Layer class={layerClass()}>
                <Show when={fillObject() != null || hasEntryFills()}>
                  <defs>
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
                        entries={secs().map((sector, index) => ({
                          index,
                          payload: sector.payload,
                          color: getEntryShapeColors(
                            sector.payload,
                            merged.fill,
                            merged.stroke,
                            unthemedColors(),
                          ).fill,
                        }))}
                      />
                    </Show>
                  </defs>
                </Show>
                <Show when={merged.background}>
                  {(background) => (
                    <Layer class="recharts-radial-bar-background">
                      <RadialBarBackground
                        sectors={secs()}
                        background={background()}
                        cornerRadius={merged.cornerRadius}
                        radialBarProps={props}
                      />
                    </Layer>
                  )}
                </Show>
                <DataLabelThemeContextProvider value={resolveLabelTheme}>
                  <DataLabelColorsContextProvider value={labelColors}>
                    <PolarLabelListContextProvider value={labelListEntries}>
                      <Layer class="recharts-radial-bar-sectors">
                        <AnimatedItems
                          animationInput={secs()}
                          animationIdPrefix="recharts-radialbar-"
                          items={secs()}
                          previousItemsRef={previousSectorsRef}
                          isAnimationActive={merged.isAnimationActive}
                          animationBegin={merged.animationBegin}
                          animationDuration={merged.animationDuration}
                          animationEasing={merged.animationEasing}
                          onAnimationStart={handleAnimationStart}
                          onAnimationEnd={handleAnimationEnd}
                          animationInterpolateFn={merged.animationInterpolateFn}
                          animationMatchBy={merged.animationMatchBy}
                          layout={untrack(() => polarLayout()) ?? "centric"}
                          // Keyed by index: the sectors are new objects in every frame, and their
                          // elements must stay mounted while they animate. No wrapping layer: the
                          // sectors are children of the sectors layer, as in recharts.
                          renderFrame={(frame) => {
                            // What recharts' `RadialBarSectors` computes for each sector in its render
                            // (RadialBar.tsx:224-262), in one memo per frame: each sector reads only its own.
                            const rows = createMemo((): ReadonlyArray<RadialBarSectorRow> => {
                              const { items, animationElapsedTime, isEntrance } = frame();
                              const animating = isAnimating() || animationElapsedTime < 1;
                              const base = baseProps();
                              const cornerRadius = parseCornerRadius(merged.cornerRadius);
                              const colors = unthemedColors();
                              return items.map((entry, index) => ({
                                entry,
                                index,
                                baseProps: base,
                                cornerRadius,
                                entryStyleOverrides: getEntryStyleOverrides(entry, colors),
                                // a data entry with its own fill object paints with its own definition
                                paintFill:
                                  readEntryFill(entry.payload).fillObject == null
                                    ? undefined
                                    : getFillUrl(getEntryFillId(id, index)),
                                animationElapsedTime,
                                isAnimating: animating,
                                isEntrance,
                              }));
                            });
                            // The active sector renders in the active-bar layer, and not among the
                            // others (RadialBar.tsx:255-262).
                            const activeRows = createMemo((): ReadonlyArray<RadialBarSectorRow> => {
                              const key = merged.activeShape ? activeIndex() : null;
                              const row = key == null ? undefined : rows()[Number(key)];
                              return row == null ? [] : [row];
                            });
                            const inactiveRows = createMemo(
                              (): ReadonlyArray<RadialBarSectorRow> => {
                                const active = activeRows()[0];
                                return active == null
                                  ? rows()
                                  : rows().filter((row) => row !== active);
                              },
                            );
                            // One boundary per sector for both of its elements.
                            const boundaryOf = createItemMouseBoundaries(
                              (index, event) => {
                                const entry = untrack(rows)[index]?.entry;
                                if (entry != null) {
                                  onItemEnter(entry, index)(event);
                                }
                              },
                              (index, event) => {
                                const entry = untrack(rows)[index]?.entry;
                                if (entry != null) {
                                  onItemLeave(entry, index)(event);
                                }
                              },
                              itemBoundaries,
                            );
                            return (
                              <>
                                {/* Keyed by index (`sector-${i}`): the sectors are new objects in every
                                    frame, and their elements must stay mounted while they animate. */}
                                <For each={inactiveRows()} keyed={(row) => row.index}>
                                  {(row) => (
                                    <RadialBarSectorElement
                                      row={row()}
                                      active={false}
                                      boundary={boundaryOf(untrack(row).index)}
                                    />
                                  )}
                                </For>
                                {/* The active one in its own layer, as recharts wraps it in a ZIndexLayer (keyed like the others). */}
                                <For each={activeRows()} keyed={(row) => row.index}>
                                  {(row) => (
                                    <ZIndexLayer zIndex={DefaultZIndexes.activeBar}>
                                      <RadialBarSectorElement
                                        row={row()}
                                        active
                                        boundary={boundaryOf(untrack(row).index)}
                                      />
                                    </ZIndexLayer>
                                  )}
                                </For>
                              </>
                            );
                          }}
                        />
                        <LabelListFromLabelProp label={merged.label} />
                        {props.children}
                      </Layer>
                    </PolarLabelListContextProvider>
                  </DataLabelColorsContextProvider>
                </DataLabelThemeContextProvider>
              </Layer>
            </ZIndexLayer>
          );
        }}
      </Show>
    </>
  );
}
