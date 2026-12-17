// Ported from recharts 3.11.3 src/cartesian/Scatter.tsx.
//
// Solid deviations: a custom `shape`, `activeShape` or `line` is a render function, not an element;
// children (<ErrorBar>, <LabelList>) mount once outside of the points, see the end of the file.
import { createMemo, For, merge, omit, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import { useActiveTooltipIndexSelector } from "../state/sharedSelectors";
import { useIsPanorama } from "../context/PanoramaContext";
import { useUniqueId } from "../util/useUniqueId";
import { useCartesianChartLayout, useViewBox } from "../context/chartLayoutContext";
import {
  AnimatedItems,
  type AnimationInterpolateFn,
  useAnimationCallbacks,
} from "../animation/AnimatedItems";
import { matchAppend, type AnimationMatchByProp } from "../animation/matchBy";
import type { MutableRef } from "../animation/useAnimationStartSnapshot";
import type { EasingInput } from "../animation/easing";
import { Layer } from "../container/Layer";
import { type InnerSymbolsProp, Symbols } from "../shape/Symbols";
import { Curve, type CurveProps, type CurveType } from "../shape/Curve";
import {
  type CamelSvgProps,
  pickSvgPropertiesKeepCase,
  svgPropertiesNoEventsFromUnknownKeepCase,
} from "../util/svgPropertiesNoEvents";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import {
  createItemMouseBoundaries,
  createMouseBoundaryGroup,
  type MouseBoundaryHandlers,
  withMouseBoundary,
} from "../util/mouseBoundary";
import { DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME } from "../util/Constants";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { useCells } from "../util/useCells";
import { useEffectiveDataKey } from "../util/useEffectiveDataKey";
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
import type { ColorStyles2D } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import { getActiveStyleOverrides, useThemedActiveStyles } from "../theme/activeStyles";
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
import { GraphicalItemClipPath, useNeedsClip } from "./GraphicalItemClipPath";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import type { CellProps } from "../component/Cell";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
  type ImplicitLabelListType,
  LabelListFromLabelProp,
  SetLabelListClipArea,
} from "../component/LabelList";
import { selectScatterPoints } from "../state/selectors/scatterSelectors";
import { Shape } from "../util/ActiveShapeUtils";
import { RegisterGraphicalItemId } from "../context/RegisterGraphicalItemId";
import { SetErrorBarContext } from "../context/ErrorBarContext";
import type { ErrorBarDataItem, ErrorBarDataPointFormatter, ErrorBarDirection } from "./ErrorBar";
import { ScatterSettings } from "../state/types/ScatterSettings";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import {
  TooltipPayload,
  TooltipPayloadConfiguration,
  TooltipPayloadEntry,
} from "../state/tooltipSlice";
import { SetLegendPayload } from "../state/SetLegendPayload";
import { LegendPayload } from "../component/DefaultLegendContent";
import {
  useMouseClickItemDispatch,
  useMouseEnterItemDispatch,
  useMouseLeaveItemDispatch,
} from "../context/tooltipContext";
import { AxisId } from "../state/cartesianAxisSlice";
import { getDataKeyOnAxis } from "../state/selectors/effectiveDataKeySelectors";
import {
  getEntryShapeColors,
  getEntryStyleOverrides,
  hasOwnColors,
  type UnthemedColors,
  useUnthemedColors,
} from "../theme/dataEntryStyles";
import { ChartData } from "../state/chartDataSlice";
import {
  AnimationDuration,
  CartesianLayout,
  Coordinate,
  DataKey,
  ActiveShape,
  LayoutType,
  LegendType,
  NullableCoordinate,
  type ShapeAnimationProps,
  SymbolType,
  TickItem,
  TooltipType,
  TrapezoidViewBox,
} from "../util/types";
import { getCateCoordinateOfLine, getTooltipNameProp, getValueByDataKey } from "../util/ChartUtils";
import { getLinearRegression, interpolate, isNan, isNullish, isNumOrStr } from "../util/DataUtils";
import { BaseAxisWithScale, implicitZAxis, ZAxisWithScale } from "../state/selectors/axisSelectors";
import type { Formatter, ValueType } from "../component/DefaultTooltipContent";
import { registerInStore } from "../state/registerInStore";
import { trackData } from "../state/opaque";

export interface ScatterPointNode {
  x?: number | string;
  y?: number | string;
  z?: number | string;
}

/**
 * The point also carries the other properties of its data entry, except for `id`.
 *
 * The coordinates are nullable because the value can be out of the domain. The default symbols
 * do not render such points, custom shapes receive them.
 */
export interface ScatterPointItem {
  /** The x coordinate of the point center in pixels. */
  cx: number | undefined;
  /** The y coordinate of the point center in pixels. */
  cy: number | undefined;
  /** The x coordinate (in pixels) of the top-left corner of the rectangle that wraps the point. */
  x: number | undefined;
  /** The y coordinate (in pixels) of the top-left corner of the rectangle that wraps the point. */
  y: number | undefined;
  /**
   * ScatterPointItem size is an abstract number that is used to calculate the radius of the point.
   * It's not the radius itself, but rather a value that is used to calculate the radius.
   * Interacts with the zAxis range.
   */
  size: number;
  /** Width of the point in pixels. */
  width: number;
  /** Height of the point in pixels. */
  height: number;
  node: ScatterPointNode;
  payload?: unknown;
  tooltipPayload?: TooltipPayload;
  tooltipPosition: Coordinate;
}

/** The props that a custom `shape` or `activeShape` receives. */
export type ScatterShapeProps = ScatterPointItem &
  ShapeAnimationProps & {
    isActive: boolean;
    index: number;
    fill?: string;
    fillOpacity?: number | string;
    stroke?: string;
    [DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME]: string;
  };

type ScatterSymbolShapeProps = ScatterShapeProps & InnerSymbolsProp;

export type ScatterCustomizedShape =
  | ActiveShape<ScatterSymbolShapeProps, SVGPathElement>
  | SymbolType;

/** Per-point event handler: `(data, index, event)`. */
export type ScatterMouseEvent = (data: ScatterPointItem, index: number, event: MouseEvent) => void;

export type ScatterTouchEvent = (data: ScatterPointItem, index: number, event: TouchEvent) => void;

const coerceNode = (value: unknown): number | string | undefined =>
  isNumOrStr(value) ? value : undefined;

const tooltipValue = (value: unknown): ValueType | undefined =>
  isNumOrStr(value) ? value : undefined;

/** The color a point is rendered with, so that the Tooltip shows the same color as the symbol. */
export function getScatterEntryColor(
  entry: unknown,
  seriesFill: string | undefined,
  seriesStroke: string | undefined,
  unthemedColors: UnthemedColors | undefined,
): string | undefined {
  // When the entry defines its own colors, the theme is suppressed for that entry at render time,
  // and the explicit Scatter props fill in the rest (see getEntryStyleOverrides).
  const series =
    unthemedColors != null && hasOwnColors(entry)
      ? unthemedColors
      : { fill: seriesFill, stroke: seriesStroke };
  const rawFill = getValueByDataKey(entry, "fill");
  const fill = typeof rawFill === "string" ? rawFill : undefined;
  const rawStroke = getValueByDataKey(entry, "stroke");
  const stroke = typeof rawStroke === "string" ? rawStroke : undefined;
  return fill ?? series.fill ?? stroke ?? series.stroke;
}

export function computeScatterPoints({
  displayedData,
  xAxis,
  yAxis,
  zAxis,
  scatterSettings,
  xAxisTicks,
  yAxisTicks,
  cells,
  layout,
  seriesFill,
  seriesStroke,
  unthemedColors,
}: {
  displayedData: ReadonlyArray<unknown>;
  xAxis: BaseAxisWithScale;
  yAxis: BaseAxisWithScale;
  zAxis: ZAxisWithScale | undefined;
  scatterSettings: ScatterSettings;
  xAxisTicks: ReadonlyArray<TickItem> | undefined;
  yAxisTicks: ReadonlyArray<TickItem> | undefined;
  /** Per-point <Cell> presentation props, indexed by displayed-data position. */
  cells?: ReadonlyArray<CellProps> | undefined;
  layout: LayoutType | undefined;
  seriesFill: string | undefined;
  seriesStroke: string | undefined;
  unthemedColors: UnthemedColors | undefined;
}): ReadonlyArray<ScatterPointItem> {
  // Scatter reads from two axes so it has two dataKeys.
  // On the value axis, the Scatter dataKey wins and the axis is the fallback - same as all other
  // graphical items. On the other axis, the axis dataKey wins.
  const xAxisDataKey = getDataKeyOnAxis(scatterSettings.dataKey, xAxis.dataKey, layout, "xAxis");
  const yAxisDataKey = getDataKeyOnAxis(scatterSettings.dataKey, yAxis.dataKey, layout, "yAxis");
  const zAxisDataKey = zAxis && zAxis.dataKey;
  const defaultRangeZ = zAxis ? zAxis.range : implicitZAxis.range;
  const defaultZ = defaultRangeZ && defaultRangeZ[0];
  const xBandSize = xAxis.scale.bandwidth ? xAxis.scale.bandwidth() : 0;
  const yBandSize = yAxis.scale.bandwidth ? yAxis.scale.bandwidth() : 0;

  return displayedData.map((entry: unknown, index): ScatterPointItem => {
    const x: unknown = getValueByDataKey(entry, xAxisDataKey);
    const y: unknown = getValueByDataKey(entry, yAxisDataKey);
    const rawZ: unknown = getValueByDataKey(entry, zAxisDataKey);
    const z: unknown = isNullish(rawZ) || isNan(rawZ) ? "-" : rawZ;
    const pointColor = getScatterEntryColor(entry, seriesFill, seriesStroke, unthemedColors);

    const tooltipPayload: Array<TooltipPayloadEntry> = [
      {
        name: isNullish(xAxis.dataKey) ? scatterSettings.name : xAxis.name || String(xAxisDataKey),
        unit: xAxis.unit ?? "",
        value: tooltipValue(x),
        payload: entry,
        dataKey: xAxisDataKey,
        type: scatterSettings.tooltipType,
        graphicalItemId: scatterSettings.id,
        color: pointColor,
        fill: pointColor,
      },
      {
        name: isNullish(yAxis.dataKey) ? scatterSettings.name : yAxis.name || String(yAxisDataKey),
        unit: yAxis.unit ?? "",
        value: tooltipValue(y),
        payload: entry,
        dataKey: yAxisDataKey,
        type: scatterSettings.tooltipType,
        graphicalItemId: scatterSettings.id,
        color: pointColor,
        fill: pointColor,
      },
    ];
    if (z !== "-" && zAxis != null) {
      tooltipPayload.push({
        // recharts names it `zAxis.name || zAxis.dataKey`: a numeric dataKey stays a number.
        name:
          zAxis.name ||
          (typeof zAxis.dataKey === "string" || typeof zAxis.dataKey === "number"
            ? zAxis.dataKey
            : undefined),
        unit: zAxis.unit ?? "",
        value: tooltipValue(z),
        payload: entry,
        dataKey: zAxisDataKey,
        type: scatterSettings.tooltipType,
        graphicalItemId: scatterSettings.id,
        color: pointColor,
        fill: pointColor,
      });
    }

    const cx = getCateCoordinateOfLine({
      axis: xAxis,
      ticks: xAxisTicks,
      bandSize: xBandSize,
      entry,
      index,
      dataKey: xAxisDataKey,
    });
    const cy = getCateCoordinateOfLine({
      axis: yAxis,
      ticks: yAxisTicks,
      bandSize: yBandSize,
      entry,
      index,
      dataKey: yAxisDataKey,
    });
    const size = z !== "-" && zAxis != null ? (zAxis.scale.map(z) ?? defaultZ) : defaultZ;
    const radius = size == null ? 0 : Math.sqrt(Math.max(size, 0) / Math.PI);

    // An `id` in the data would be repeated on the rendered elements. It stays available in `payload`.
    const entryWithoutId: Record<string, unknown> =
      typeof entry === "object" && entry !== null ? { ...entry } : {};
    delete entryWithoutId.id;
    const point: ScatterPointItem = {
      ...entryWithoutId,
      cx: cx ?? undefined,
      cy: cy ?? undefined,
      x: cx == null ? undefined : cx - radius,
      y: cy == null ? undefined : cy - radius,
      width: 2 * radius,
      height: 2 * radius,
      size: size ?? 0,
      node: { x: coerceNode(x), y: coerceNode(y), z: coerceNode(z) },
      tooltipPayload,
      tooltipPosition: { x: cx ?? 0, y: cy ?? 0 },
      payload: entry,
      ...cells?.[index],
    };
    return withEntryFillColor(point, entry);
  });
}

// Matched points tween, added points grow their size from 0, removed points are dropped immediately.
const defaultScatterAnimateItems: AnimationInterpolateFn<ScatterPointItem, CartesianLayout> = (
  items,
  t,
) => {
  if (items == null) return [];
  if (t === 1) {
    return items.flatMap((item) => (item.status === "removed" ? [] : [item.next]));
  }
  return items.flatMap((item): ScatterPointItem[] => {
    if (item.status === "removed") return [];
    if (item.status === "matched") {
      return [
        {
          ...item.next,
          cx: item.next.cx == null ? undefined : interpolate(item.prev.cx, item.next.cx, t),
          cy: item.next.cy == null ? undefined : interpolate(item.prev.cy, item.next.cy, t),
          size: interpolate(item.prev.size, item.next.size, t),
        },
      ];
    }
    // added
    return [{ ...item.next, size: interpolate(0, item.next.size, t) }];
  });
};

interface ScatterOwnProps<
  DataPointType = Record<string, unknown>,
  DataValueType = unknown,
> extends ItemEventHandlers<ScatterPointItem> {
  xAxisId?: AxisId;
  yAxisId?: AxisId;
  zAxisId?: AxisId;
  dataKey?: DataKey<DataPointType, DataValueType>;
  data?: ChartData<DataPointType>;
  name?: string | number;
  /**
   * The fill of the points. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient.
   *
   * With a fill object, Recharts renders the definition with a unique ID, in the chart and in the Legend icon.
   * Tooltip and labels use the solid `color` of the fill object.
   * If the fill object has no `color`, the points keep the theme colors and the definition gets the theme color.
   * Data entries with their own `fill` keep it.
   *
   * @example <Scatter fill={{ definition: linearGradient(gradients.fadeDown) }} />
   */
  fill?: string | RechartsFill;
  fillOpacity?: number | string;
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeDasharray?: number | string;
  /**
   * Renders line connecting individual points.
   * Options:
   * - `false`: no line is drawn.
   * - `true`: a default line is drawn.
   * - `function`: the function will be called with the props of the line to render a customized line.
   * - `object`: the option is the props of Curve element.
   *
   * Also see the `lineType` prop which controls how is this line calculated.
   *
   * @defaultValue false
   * @example <Scatter line={{ strokeDasharray: "5 5" }} />
   */
  line?: boolean | CurveProps | ((props: CurveProps) => JSX.Element);
  /** How the connecting line is computed: through every point ("joint") or a linear regression ("fitting"). */
  lineType?: "fitting" | "joint";
  /** Curve interpolation for the joint line. Has no effect for lineType="fitting". */
  lineJointType?: CurveType;
  /**
   * Determines the shape of individual data points.
   * - Can be one of the predefined shapes as a string, which will be passed to {@link Symbols} component.
   * - If set a function, the function will be called to render customized shape.
   * - During animations, the function shape also receives `animationElapsedTime`, `isAnimating`, and `isEntrance`.
   *
   * @defaultValue circle
   */
  shape?: ScatterCustomizedShape;
  /**
   * This component is rendered when this graphical item is activated
   * (could be by mouse hover, touch, keyboard, programmatically).
   *
   * @example <Scatter activeShape={{ fill: "red" }} />
   */
  activeShape?: ScatterCustomizedShape;
  /**
   * The type of icon in legend.
   * If set to 'none', no legend item will be rendered.
   *
   * By default, the legend icon shows the same predefined symbol as the data points, if they use one.
   *
   * @defaultValue 'circle'
   */
  legendType?: LegendType;
  tooltipType?: TooltipType;
  /** Formats this Scatter's tooltip value; takes precedence over the Tooltip-level `formatter`. */
  formatter?: Formatter;
  hide?: boolean;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  /** Custom per-frame interpolation for the scatter points (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<ScatterPointItem, CartesianLayout>;
  /** How prev/next points are matched across data updates (v3.9). @defaultValue matchAppend */
  animationMatchBy?: AnimationMatchByProp<ScatterPointItem>;
  /**
   * Z-Index of this component and its children; the higher, the more on top.
   * @defaultValue 600 (DefaultZIndexes.scatter)
   */
  zIndex?: number;
  id?: string;
  class?: string;
  onMouseEnter?: ScatterMouseEvent;
  onMouseLeave?: ScatterMouseEvent;
  onClick?: ScatterMouseEvent;
  onMouseMove?: ScatterMouseEvent;
  onMouseDown?: ScatterMouseEvent;
  onMouseUp?: ScatterMouseEvent;
  onMouseOver?: ScatterMouseEvent;
  onMouseOut?: ScatterMouseEvent;
  onTouchStart?: ScatterTouchEvent;
  onTouchMove?: ScatterTouchEvent;
  onTouchEnd?: ScatterTouchEvent;
  /** Per-point labels (via LabelList). @defaultValue false */
  label?: ImplicitLabelListType;
  /** <Cell> children supplying per-point fill/class overrides. */
  children?: JSX.Element;
}

export interface ScatterProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends
    Omit<
      CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
      keyof ScatterOwnProps | "ref" | "style" | `on${string}`
    >,
    ScatterOwnProps<DataPointType, DataValueType> {
  style?: JSX.CSSProperties;
}

export const scatterDefaultProps = {
  xAxisId: 0,
  yAxisId: 0,
  zAxisId: 0,
  label: false,
  legendType: "circle",
  shape: "circle",
  line: false,
  lineType: "joint",
  lineJointType: "linear",
  hide: false,
  isAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 400,
  animationEasing: "linear",
  animationInterpolateFn: defaultScatterAnimateItems,
  animationMatchBy: matchAppend,
  zIndex: DefaultZIndexes.scatter,
} as const satisfies Partial<ScatterProps>;

const scatterErrorBarFormatter: ErrorBarDataPointFormatter = (
  entry: unknown,
  dataKey: DataKey<unknown>,
  direction: ErrorBarDirection,
): ErrorBarDataItem => {
  const cx = getValueByDataKey(entry, "cx");
  const cy = getValueByDataKey(entry, "cy");
  const node = getValueByDataKey(entry, "node");
  return {
    x: typeof cx === "number" ? cx : undefined,
    y: typeof cy === "number" ? cy : undefined,
    value: Number(getValueByDataKey(node, direction === "x" ? "x" : "y")),
    errorVal: getValueByDataKey(entry, dataKey),
  };
};

type ScatterSymbolProps = {
  option: ScatterCustomizedShape;
  shapeProps: ScatterShapeProps;
};

const renderSymbols = (props: ScatterSymbolShapeProps): JSX.Element => <Symbols {...props} />;

/** What a point draws, without its active state. */
type ScatterPointRow = { entry: ScatterPointItem; index: number; shapeProps: ScatterShapeProps };

function ScatterSymbol(props: ScatterSymbolProps): JSX.Element {
  const option = (): ActiveShape<ScatterSymbolShapeProps, SVGPathElement> | undefined =>
    typeof props.option === "string" ? undefined : props.option;
  const shapeProps = (): ScatterSymbolShapeProps =>
    typeof props.option === "string"
      ? { type: props.option, ...props.shapeProps }
      : props.shapeProps;
  return (
    <Shape<ScatterSymbolShapeProps, SVGPathElement>
      option={option()}
      DefaultShape={renderSymbols}
      shapeProps={shapeProps()}
    />
  );
}

function ScatterLine(props: {
  points: ReadonlyArray<ScatterPointItem>;
  line: ScatterProps["line"];
  lineType: ScatterProps["lineType"];
  lineJointType: CurveType;
  scatterSvgProps: Record<string, unknown>;
}): JSX.Element {
  const linePoints = (): ReadonlyArray<NullableCoordinate> => {
    const [first, ...rest] = props.points;
    if (first == null) {
      return [];
    }
    if (props.lineType === "fitting") {
      const { xmin, xmax, a, b } = getLinearRegression([first, ...rest]);
      return [
        { x: xmin, y: a * xmin + b },
        { x: xmax, y: a * xmax + b },
      ];
    }
    return props.points.map((entry) => ({ x: entry.cx ?? null, y: entry.cy ?? null }));
  };
  const lineProps = (): CurveProps => {
    const { fill } = props.scatterSvgProps;
    return {
      ...props.scatterSvgProps,
      fill: "none",
      stroke: typeof fill === "string" ? fill : undefined,
      ...svgPropertiesNoEventsFromUnknownKeepCase(props.line),
      points: linePoints(),
    };
  };
  const renderLine = (): JSX.Element =>
    typeof props.line === "function" ? (
      props.line(lineProps())
    ) : (
      <Curve {...lineProps()} type={props.lineJointType} />
    );
  return (
    <Show when={props.line && props.points.length > 0}>
      <Layer class="recharts-scatter-line">{renderLine()}</Layer>
    </Show>
  );
}

// These are dispatched to the tooltip too, so each point binds them on its own.
const itemDispatchEvents: ReadonlyArray<string> = ["onMouseEnter", "onMouseLeave", "onClick"];

const themedStyleKeys = [
  "fill",
  "stroke",
  "strokeWidth",
  "strokeOpacity",
  "fillOpacity",
  "strokeDasharray",
] as const;

/** Leaves out the undefined styles, so that they do not hide the styles of the data entry. */
function getDefinedStyles(styles: ColorStyles2D): ColorStyles2D {
  const { fill, stroke, strokeWidth, strokeOpacity, fillOpacity, strokeDasharray } = styles;
  return {
    ...(fill !== undefined && { fill }),
    ...(stroke !== undefined && { stroke }),
    ...(strokeWidth !== undefined && { strokeWidth }),
    ...(strokeOpacity !== undefined && { strokeOpacity }),
    ...(fillOpacity !== undefined && { fillOpacity }),
    ...(strokeDasharray !== undefined && { strokeDasharray }),
  };
}

interface ScatterComponent {
  <DataPointType = Record<string, unknown>, DataValueType = unknown>(
    props: ScatterProps<DataPointType, DataValueType>,
  ): JSX.Element;
  (props: ScatterProps<unknown>): JSX.Element;
}

export const Scatter: ScatterComponent = (props: ScatterProps<unknown>): JSX.Element => {
  const store = useAppStore();
  // The props as the user wrote them. From here on, `fill` is the base color.
  const outsideProps = merge(omit(props, "fill"), {
    get fill(): string | undefined {
      return splitFill(props.fill).color;
    },
  });
  const effectiveDataKey = useEffectiveDataKey({
    get dataKey() {
      return outsideProps.dataKey;
    },
    get xAxisId() {
      return outsideProps.xAxisId ?? scatterDefaultProps.xAxisId;
    },
    get yAxisId() {
      return outsideProps.yAxisId ?? scatterDefaultProps.yAxisId;
    },
  });
  const themeSelector = useGraphicalItemIdentity(effectiveDataKey, outsideProps);
  const themeFillObject = useGraphicalItemThemeFill(effectiveDataKey, outsideProps);
  const fillObject = createMemo(() => splitFill(props.fill).fillObject ?? themeFillObject());
  const resolveLabelTheme = useSeriesLabelThemeResolver(themeSelector);
  const unthemedColors = useUnthemedColors(outsideProps);
  const themedActiveStyles = useThemedActiveStyles(themeSelector, outsideProps);
  const themedProps = useBackwardsCompatibleTheme<ColorStyles2D>(
    themeSelector,
    () => outsideProps,
    undefined,
  );
  // Compared by value: the points depend on the colors, and new points start an animation.
  const styles = createMemo<ColorStyles2D>(
    () => {
      const { fill, stroke, strokeWidth, strokeOpacity, strokeDasharray, fillOpacity } =
        themedProps();
      return { fill, stroke, strokeWidth, strokeOpacity, strokeDasharray, fillOpacity };
    },
    { equals: (a, b) => themedStyleKeys.every((key) => a[key] === b[key]) },
  );
  const merged = resolveDefaultProps(
    merge(outsideProps, {
      // the legend shows the same symbol as the points, unless legendType says otherwise
      get legendType() {
        return (
          outsideProps.legendType ??
          (typeof outsideProps.shape === "string" ? outsideProps.shape : undefined)
        );
      },
      get fill() {
        return styles().fill;
      },
      get fillOpacity() {
        return styles().fillOpacity;
      },
      get stroke() {
        return styles().stroke;
      },
      get strokeOpacity() {
        return styles().strokeOpacity;
      },
      get strokeWidth() {
        return styles().strokeWidth;
      },
      get strokeDasharray() {
        return styles().strokeDasharray;
      },
    }),
    scatterDefaultProps,
  );
  const isPanorama = useIsPanorama();
  const id = useUniqueId("recharts-scatter", () => props.id);
  const { needClip } = useNeedsClip(
    () => merged.xAxisId,
    () => merged.yAxisId,
  );
  const clipPath = createMemo(() => (needClip() ? `url(#clipPath-${id})` : undefined));

  if (store != null) {
    registerInStore<ScatterSettings>(
      () => ({
        id,
        type: "scatter",
        isPanorama,
        data: trackData(merged.data),
        dataKey: merged.dataKey,
        xAxisId: merged.xAxisId,
        yAxisId: merged.yAxisId,
        zAxisId: merged.zAxisId,
        hide: merged.hide,
        tooltipType: merged.tooltipType,
        name: merged.name,
      }),
      {
        add: (next) => store.actions.graphicalItems.addCartesianGraphicalItem(next),
        replace: (prev, next) =>
          store.actions.graphicalItems.replaceCartesianGraphicalItem({ prev, next }),
        remove: (prev) => store.actions.graphicalItems.removeCartesianGraphicalItem(prev),
      },
    );
  }

  const cells = useCells(() => props.children);
  const points = useAppSelector((state) =>
    selectScatterPoints(
      state,
      merged.xAxisId,
      merged.yAxisId,
      merged.zAxisId,
      id,
      isPanorama,
      cells(),
      merged.fill,
      merged.stroke,
      unthemedColors(),
    ),
  );

  const chartViewBox = useViewBox();
  // Lazy: without a LabelList nothing reads the data points.
  const labelListEntries = createMemo<ReadonlyArray<CartesianLabelListEntry>>(
    () =>
      (points() ?? []).map((point): CartesianLabelListEntry => {
        // The label is placed around the x and y of the point, not cx and cy.
        const viewBox: TrapezoidViewBox = {
          x: point.x ?? 0,
          y: point.y ?? 0,
          width: point.width,
          height: point.height,
          lowerWidth: point.width,
          upperWidth: point.width,
        };
        return {
          ...viewBox,
          // Scatter has one value for X and one for Y, so LabelList picks one with its own `dataKey`.
          value: undefined,
          payload: point.payload,
          viewBox,
          // as recharts (Scatter.tsx:652, 689): a label outside of the symbol may use the chart's width
          parentViewBox: chartViewBox(),
          fill: undefined,
        };
      }),
    { lazy: true },
  );
  const labelColors: DataLabelColors = {
    hasFilledShapes: false,
    getShapeColors: (index) =>
      getEntryShapeColors(points()?.[index]?.payload, merged.fill, merged.stroke, unthemedColors()),
  };

  // Labels are hidden while the symbols animate.
  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks();
  const labelContextEntries = () => (isAnimating() ? undefined : labelListEntries());

  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => ({
    dataDefinedOnItem: points()?.map((p) => p.tooltipPayload),
    getPosition: (index) => points()?.[Number(index)]?.tooltipPosition,
    settings: {
      stroke: merged.stroke,
      strokeWidth: merged.strokeWidth,
      fill: merged.fill,
      dataKey: merged.dataKey,
      nameKey: undefined,
      name: getTooltipNameProp(merged.name, merged.dataKey),
      hide: merged.hide,
      type: merged.tooltipType,
      color: merged.fill,
      unit: "",
      formatter: merged.formatter,
      graphicalItemId: id,
    },
  }));

  // Without the children: reading them would render them.
  const legendProps = omit(merged, "children");
  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() => [
    {
      inactive: merged.hide,
      dataKey: merged.dataKey,
      type: merged.legendType,
      /*
       * Only an explicit shape describes the points to the legend, so that the legend of a Scatter
       * with the default shape stays unchanged. The legend symbol gets the same fill and stroke as the points,
       * so that a stroke-only shape (fill="none") stays visible in the legend.
       */
      dot:
        typeof outsideProps.shape === "string"
          ? { symbol: outsideProps.shape, fill: merged.fill, stroke: merged.stroke }
          : undefined,
      color: merged.fill,
      fill: fillObject(),
      value: getTooltipNameProp(merged.name, merged.dataKey),
      payload: { ...legendProps },
    },
  ]);

  // The hooks read the handler and the dataKey when the event fires.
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

  // The latest visible frame, so that new data animates from where the points currently are.
  const previousPointsRef: MutableRef<ReadonlyArray<ScatterPointItem> | null | undefined> = {
    current: null,
  };
  const layout = useCartesianChartLayout();
  // Without the id: it belongs to the layer, and would be repeated on the line.
  const propsWithoutId = omit(merged, "id");
  const scatterSvgProps = createMemo(() => pickSvgPropertiesKeepCase(propsWithoutId));
  const pointStyles = createMemo<ColorStyles2D>(() => ({
    ...getDefinedStyles(styles()),
    ...(fillObject() == null ? undefined : { fill: getFillUrl(getSeriesFillId(id)) }),
  }));

  const activeTooltipIndex = useActiveTooltipIndexSelector();
  // The index of the active point. Only with an active shape, so that a hover does not update the points.
  const activeKey = createMemo(() => (merged.activeShape ? activeTooltipIndex() : null) ?? null);
  const activeOption = (): ScatterCustomizedShape | undefined =>
    merged.activeShape === false ? undefined : merged.activeShape;

  /** A point, as recharts' `ScatterPoint` draws it (Scatter.tsx:741-812). */
  const Point = (point: {
    row: ScatterPointRow;
    active: boolean;
    boundary: MouseBoundaryHandlers<MouseEvent>;
  }): JSX.Element => {
    const entry = (): ScatterPointItem => point.row.entry;
    // Read once: the boundary belongs to the point.
    const boundary = untrack(() => point.boundary);
    const events = createMemo(() =>
      withMouseBoundary(
        {
          ...adaptEventsOfChild(props, entry, () => point.row.index, itemDispatchEvents),
          onClick: (event: MouseEvent) => onItemClick(entry(), point.row.index)(event),
        },
        boundary,
      ),
    );
    const shapeProps = (): ScatterShapeProps =>
      point.active
        ? {
            ...point.row.shapeProps,
            ...getActiveStyleOverrides(activeOption(), themedActiveStyles(), point.row.entry),
            isActive: true,
          }
        : point.row.shapeProps;
    return (
      // Not a Layer: which handlers there are can change, and a component cannot spread a signal.
      <g class="recharts-layer recharts-scatter-symbol" {...events()}>
        <ScatterSymbol
          option={(point.active ? activeOption() : undefined) ?? merged.shape}
          shapeProps={shapeProps()}
        />
      </g>
    );
  };

  return (
    <>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
      <SetLegendPayload id={id} legendPayload={legendPayload()} />
      <DataLabelThemeContextProvider value={resolveLabelTheme}>
        <DataLabelColorsContextProvider value={labelColors}>
          <SetLabelListClipArea xAxisId={merged.xAxisId} yAxisId={merged.yAxisId}>
            <CartesianLabelListContextProvider value={labelContextEntries}>
              <Show when={!merged.hide && points()}>
                {(pts) => {
                  const hasEntryFills = createMemo(() =>
                    hasEntryFillObjects(pts().map((point) => point.payload)),
                  );
                  return (
                    <ZIndexLayer zIndex={merged.zIndex}>
                      <Layer
                        class={
                          merged.class ? `recharts-scatter ${merged.class}` : "recharts-scatter"
                        }
                        clipPath={clipPath()}
                        id={id}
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
                                entries={pts().map((point, index) => ({
                                  index,
                                  payload: point.payload,
                                  color: getEntryShapeColors(
                                    point.payload,
                                    merged.fill,
                                    merged.stroke,
                                    unthemedColors(),
                                  ).fill,
                                }))}
                              />
                            </Show>
                          </defs>
                        </Show>
                        <Layer>
                          <AnimatedItems
                            animationInput={pts()}
                            animationIdPrefix="recharts-scatter-"
                            items={pts()}
                            previousItemsRef={previousPointsRef}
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
                              // What recharts' `ScatterSymbols` computes for each point in its render
                              // (Scatter.tsx:815-865), in one memo per frame: each point reads only its own.
                              const rows = createMemo((): ReadonlyArray<ScatterPointRow> => {
                                const { items, animationElapsedTime, isEntrance } = frame();
                                const animating = isAnimating() || animationElapsedTime < 1;
                                const styles = pointStyles();
                                const colors = unthemedColors();
                                return items.map((entry, index) => {
                                  // a data entry with its own fill object paints with its own definition
                                  const paintFill =
                                    readEntryFill(entry.payload).fillObject == null
                                      ? undefined
                                      : getFillUrl(getEntryFillId(id, index));
                                  return {
                                    entry,
                                    index,
                                    shapeProps: {
                                      ...styles,
                                      ...getEntryStyleOverrides(entry, colors),
                                      ...entry,
                                      ...(paintFill == null ? undefined : { fill: paintFill }),
                                      isActive: false,
                                      index,
                                      animationElapsedTime,
                                      isAnimating: animating,
                                      isEntrance,
                                      [DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME]: id,
                                    },
                                  };
                                });
                              });
                              // The active point renders above the other elements, in the active-dot layer
                              // (Scatter.tsx:793-801), and not among them.
                              const activeRows = createMemo((): ReadonlyArray<ScatterPointRow> => {
                                const key = activeKey();
                                const row = key == null ? undefined : rows()[Number(key)];
                                return row == null ? [] : [row];
                              });
                              // One boundary per point for both of its elements: it moves to the active
                              // layer while it is hovered.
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
                              const inactiveRows = createMemo(
                                (): ReadonlyArray<ScatterPointRow> => {
                                  const active = activeRows()[0];
                                  return active == null
                                    ? rows()
                                    : rows().filter((row) => row !== active);
                                },
                              );
                              return (
                                <Layer>
                                  <ScatterLine
                                    points={frame().items}
                                    line={merged.line}
                                    lineType={merged.lineType}
                                    lineJointType={merged.lineJointType}
                                    scatterSvgProps={scatterSvgProps()}
                                  />
                                  {/* Keyed by index: the points are new objects in every frame, and
                                    their elements must stay mounted while they animate. */}
                                  <For each={inactiveRows()} keyed={(row) => row.index}>
                                    {(row) => (
                                      <Point
                                        row={row()}
                                        active={false}
                                        boundary={boundaryOf(untrack(row).index)}
                                      />
                                    )}
                                  </For>
                                  {/* The active one in its own layer, as recharts wraps it in a ZIndexLayer (keyed like the others). */}
                                  <For each={activeRows()} keyed={(row) => row.index}>
                                    {(row) => (
                                      <ZIndexLayer zIndex={DefaultZIndexes.activeDot}>
                                        <Point
                                          row={row()}
                                          active
                                          boundary={boundaryOf(untrack(row).index)}
                                        />
                                      </ZIndexLayer>
                                    )}
                                  </For>
                                </Layer>
                              );
                            }}
                          />
                          <LabelListFromLabelProp label={merged.label} />
                        </Layer>
                      </Layer>
                    </ZIndexLayer>
                  );
                }}
              </Show>
              {/* Children (<ErrorBar>, <LabelList>) mount once, outside of the points: mounting an ErrorBar
                again for new points would register it again, change the domain, and compute new points
                in a loop. */}
              <Show when={!merged.hide}>
                <RegisterGraphicalItemId type="scatter" id={id}>
                  {() => (
                    <SetErrorBarContext
                      xAxisId={merged.xAxisId}
                      yAxisId={merged.yAxisId}
                      data={points() ?? []}
                      dataPointFormatter={scatterErrorBarFormatter}
                      errorBarOffset={0}
                      clipPath={clipPath()}
                    >
                      {props.children}
                    </SetErrorBarContext>
                  )}
                </RegisterGraphicalItemId>
              </Show>
            </CartesianLabelListContextProvider>
          </SetLabelListClipArea>
        </DataLabelColorsContextProvider>
      </DataLabelThemeContextProvider>
    </>
  );
};
