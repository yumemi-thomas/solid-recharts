// Ported from recharts 3.11.3 src/cartesian/Line.tsx.
//
// Deviations:
//   - `RegisterGraphicalItemId` + `SetCartesianGraphicalItem` (effect-dispatch
//     components) → `registerInStore`, matching the XAxis/YAxis registration idiom.
//   - `LinePointItem.value` is typed `unknown` (recharts types it `number` via
//     `any`); the value comes from `getValueByDataKey`, which is genuinely
//     untyped, and only x/y are needed to draw. It flows through `scale.map`
//     (which accepts `unknown`) unchanged.
import { createEffect, createMemo, createSignal, merge, omit, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import {
  AnimatedItems,
  useAnimationCallbacks,
  type AnimationInterpolateFn,
} from "../animation/AnimatedItems";
import { matchByIndex, type AnimationItem, type AnimationMatchByProp } from "../animation/matchBy";
import type { MutableRef } from "../animation/useAnimationStartSnapshot";
import { LineDrawShape, type LineDrawShapeProps } from "./LineDrawShape";
import { useAnimatedLineLength } from "./useAnimatedLineLength";
import type { EasingInput } from "../animation/easing";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import { TooltipPayloadConfiguration } from "../state/tooltipSlice";
import { SetLegendPayload } from "../state/SetLegendPayload";
import { LegendPayload } from "../component/DefaultLegendContent";
import type { Formatter } from "../component/DefaultTooltipContent";
import { useIsPanorama } from "../context/PanoramaContext";
import { useCartesianChartLayout } from "../context/chartLayoutContext";
import { useUniqueId } from "../util/useUniqueId";
import { useEffectiveDataKey } from "../util/useEffectiveDataKey";
import { Layer } from "../container/Layer";
import type { CurveType, CurveProps } from "../shape/Curve";
import { Dots, type DotsDotProps, isClipDot } from "../component/Dots";
import { getLegendPayloadDot, getNoDotsLegendType } from "../shape/DotSymbol";
import { Shape } from "../util/ActiveShapeUtils";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { pickSvgPropertiesKeepCase } from "../util/svgPropertiesNoEvents";
import type { RechartsFill } from "../fill/RechartsFill";
import { splitFill } from "../fill/fillDefinitions";
import type { ColorStyles2D } from "../theme/themeFill";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import { useUnthemedColors } from "../theme/dataEntryStyles";
import { useThemedActiveStyles } from "../theme/activeStyles";
import { useGraphicalItemIdentity } from "../theme/useGraphicalItemIdentity";
import {
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  useSeriesDataLabelColors,
  useSeriesLabelThemeResolver,
} from "../theme/labelTheme";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
  type ImplicitLabelListType,
  LabelListFromLabelProp,
  SetLabelListClipArea,
} from "../component/LabelList";
import type { TrapezoidViewBox } from "../util/types";
import { getRadiusAndStrokeWidthFromDot } from "../util/getRadiusAndStrokeWidthFromDot";
import { pickEventHandlers } from "../util/adaptEventHandlers";
import { usePlotArea } from "../hooks";
import { RegisterGraphicalItemId } from "../context/RegisterGraphicalItemId";
import { SetErrorBarContext } from "../context/ErrorBarContext";
import type { ErrorBarDataItem, ErrorBarDataPointFormatter } from "./ErrorBar";
import { selectLinePoints } from "../state/selectors/lineSelectors";
import { LineSettings } from "../state/types/LineSettings";
import { AxisId } from "../state/cartesianAxisSlice";
import { ChartData } from "../state/chartDataSlice";
import {
  ActiveDotType,
  ActiveShape,
  AnimationDuration,
  CartesianLayout,
  DataKey,
  DotType,
  LegendType,
  TickItem,
  TooltipType,
} from "../util/types";
import { ActivePoints } from "../component/ActivePoints";
import { getCateCoordinateOfLine, getTooltipNameProp, getValueByDataKey } from "../util/ChartUtils";
import { interpolate, isNullish, noop } from "../util/DataUtils";
import { BaseAxisWithScale } from "../state/selectors/axisSelectors";
import { GraphicalItemClipPath, useNeedsClip } from "./GraphicalItemClipPath";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import { registerInStore } from "../state/registerInStore";
import { trackData } from "../state/opaque";

export interface LinePointItem {
  readonly value: unknown;
  readonly payload?: unknown;
  /**
   * Line coordinates can have gaps (the `connectNulls` prop bridges them), so a
   * point may have `null` x or y.
   */
  x: number | null;
  y: number | null;
}

export function computeLinePoints({
  layout,
  xAxis,
  yAxis,
  xAxisTicks,
  yAxisTicks,
  dataKey,
  bandSize,
  displayedData,
}: {
  layout: CartesianLayout;
  xAxis: BaseAxisWithScale;
  yAxis: BaseAxisWithScale;
  xAxisTicks: TickItem[];
  yAxisTicks: TickItem[];
  dataKey: DataKey<unknown> | undefined;
  bandSize: number;
  displayedData: ChartData;
}): ReadonlyArray<LinePointItem> {
  return displayedData.map((entry, index): LinePointItem => {
    const value = getValueByDataKey(entry, dataKey);

    if (layout === "horizontal") {
      const x = getCateCoordinateOfLine({
        axis: xAxis,
        ticks: xAxisTicks,
        bandSize,
        entry,
        index,
      });
      const y = isNullish(value) ? null : yAxis.scale.map(value);
      return {
        x,
        y: y ?? null,
        value,
        payload: entry,
      };
    }

    const x = isNullish(value) ? null : xAxis.scale.map(value);
    const y = getCateCoordinateOfLine({ axis: yAxis, ticks: yAxisTicks, bandSize, entry, index });
    return {
      x: x ?? null,
      y,
      value,
      payload: entry,
    };
  });
}

// SVG props (including event handlers) that Line forwards onto its <Curve>, minus
// the ones Line computes itself or redeclares below with a narrower type. Mirrors
// recharts `LineSvgProps = Omit<CurveProps, ...>` so `<Line onClick={...} />` and
// other path attributes/events type-check on the public surface.
type LineSvgProps = Omit<
  CurveProps,
  | "points"
  | "pathRef"
  | "ref"
  | "layout"
  | "baseLine"
  | "type"
  | "connectNulls"
  | "path"
  | "class"
  | "id"
  | "stroke"
  | "strokeWidth"
  | "strokeDasharray"
  | "fill"
  | "children"
>;

export interface LineProps extends LineSvgProps {
  xAxisId?: AxisId;
  yAxisId?: AxisId;
  dataKey?: DataKey<unknown>;
  data?: ChartData;
  /** Tooltip/legend display name; falls back to the dataKey. */
  name?: string | number;
  /** Unit appended in the tooltip (recharts `unit` prop). */
  unit?: string | number | null;
  /** `'none'` hides this series from the tooltip payload. */
  tooltipType?: TooltipType;
  /** Formats this Line's tooltip value; takes precedence over the Tooltip-level `formatter`. */
  formatter?: Formatter;
  type?: CurveType;
  /** The stroke color. If `"none"`, no line will be drawn. */
  stroke?: string;
  /** The width of the stroke */
  strokeWidth?: string | number;
  strokeDasharray?: string | number;
  /**
   * The fill color of the dots. A Line draws no area, so a fill object counts by its `color`.
   * That lets you spread a theme entry, whose `fill` can be a fill object, onto a Line.
   */
  fill?: string | RechartsFill;
  /** The radius of the dots. */
  r?: string | number;
  connectNulls?: boolean;
  hide?: boolean;
  /**
   * Renders a dot at each data point. Options:
   *
   * - `false`: no dots are drawn;
   * - `true`: renders the dots with default settings;
   * - `object`: the props of the dot. This will be merged with the internal calculated props of each dot.
   *   Set `symbol` to draw a predefined symbol instead of a circle;
   * - `function`: a render function of the custom dot.
   *   The legend cannot know what a custom function draws, so set a matching `legendType`;
   * - `string`: name of a predefined symbol, such as `'diamond'` or `'star'`, the same as in `legendType`.
   *   Use different symbols to tell series apart without relying on color.
   *   The legend icon shows the same symbol.
   *   To change the size of the symbol, use the object form with `symbol` and `r`.
   *
   * @defaultValue true
   */
  dot?: DotType;
  /**
   * The active dot is rendered on the closest data point when user interacts with the chart.
   * Takes the same options as `dot`.
   *
   * @defaultValue true
   */
  activeDot?: ActiveDotType;
  animateNewValues?: boolean;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  onAnimationStart?: () => void;
  onAnimationEnd?: () => void;
  /** Custom per-frame interpolation for the line points (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<LinePointItem, CartesianLayout>;
  /** How prev/next points are matched across data updates (v3.9). @defaultValue matchByIndex */
  animationMatchBy?: AnimationMatchByProp<LinePointItem>;
  label?: ImplicitLabelListType;
  /**
   * The type of icon in legend.
   * If set to 'none', no legend item will be rendered.
   *
   * By default, the legend icon shows the same predefined symbol as the data points, if they use one.
   * The `line` icon draws it in the middle of the line.
   * With a theme, it draws the default dots too, and a plain line when there are no dots.
   *
   * @defaultValue line
   */
  legendType?: LegendType;
  /** Custom line shape (function render-prop or props object). @defaultValue LineDrawShape */
  shape?: ActiveShape<LineDrawShapeProps, SVGPathElement>;
  zIndex?: number;
  id?: string;
  class?: string;
  /** Children (e.g. <ErrorBar>, <LabelList>) rendered within the item's contexts. */
  children?: JSX.Element;
}

// Compute the average x-shift between matched pairs (prev → next): the overall
// direction and magnitude of the data movement, used to extrapolate the entry/exit
// position of added/removed points (recharts `averageShift`).
function averageShift(items: ReadonlyArray<AnimationItem<LinePointItem>>): number {
  let total = 0;
  let count = 0;
  for (const item of items) {
    if (item.status === "matched" && item.prev.x != null && item.next.x != null) {
      total += item.next.x - item.prev.x;
      count++;
    }
  }
  return count > 0 ? total / count : 0;
}

// Default per-frame interpolation for Line points (the `animationInterpolateFn`
// the new AnimatedItems engine drives). Mirrors recharts 3.9 `defaultLineAnimateItems`:
// matched points tween prev→next; added points enter from where they "would have
// been" (extrapolated by the average shift); removed points exit by the same shift.
// On first render returns [] — the entrance is driven by stroke-dasharray reveal.
const defaultLineAnimateItems: AnimationInterpolateFn<LinePointItem, CartesianLayout> = (
  items,
  animationElapsedTime,
) => {
  if (items == null) {
    return [];
  }
  if (animationElapsedTime === 1) {
    return items.flatMap((item) => (item.status === "removed" ? [] : [item.next]));
  }

  const shift = averageShift(items);
  const result: LinePointItem[] = [];

  for (const item of items) {
    if (item.status === "matched") {
      result.push({
        ...item.next,
        x: interpolate(item.prev.x, item.next.x, animationElapsedTime),
        y: interpolate(item.prev.y, item.next.y, animationElapsedTime),
      });
    } else if (item.status === "added") {
      if (item.next.x != null) {
        const entryX = item.next.x - shift;
        result.push({
          ...item.next,
          x: interpolate(entryX, item.next.x, animationElapsedTime),
          y: item.next.y,
        });
      } else {
        result.push(item.next);
      }
    } else if (item.status === "removed") {
      if (item.prev.x != null) {
        const exitX = item.prev.x + shift;
        result.push({
          ...item.prev,
          x: interpolate(item.prev.x, exitX, animationElapsedTime),
          y: item.prev.y,
        });
      }
      // else: removed items are simply dropped
    }
  }

  return result;
};

// Maps a LinePointItem (erased to `unknown` by the ErrorBar context) to the
// {x, y, value, errorVal} an ErrorBar needs.
const lineErrorBarFormatter: ErrorBarDataPointFormatter = (entry, dataKey): ErrorBarDataItem => {
  // `entry` is a LinePointItem erased to `unknown` by the context; read its fields
  // via getValueByDataKey (accepts unknown) to stay cast-free.
  const x = getValueByDataKey(entry, "x");
  const y = getValueByDataKey(entry, "y");
  const payload = getValueByDataKey(entry, "payload");
  return {
    x: typeof x === "number" ? x : undefined,
    y: typeof y === "number" ? y : undefined,
    value: getValueByDataKey(entry, "value"),
    errorVal: getValueByDataKey(payload, dataKey),
  };
};

const defaultLegacyThemeProps: ColorStyles2D = {
  fill: "#fff",
  stroke: "#3182bd",
  strokeWidth: 1,
};

/**
 * The default dot fill follows the resolved line stroke so that dots read against the curve.
 * A stroke of `none` carries no color, so fall back to the themed fill instead.
 */
function getDotFillFromTheme(
  stroke: string | undefined,
  fill: string | undefined,
): string | undefined {
  return stroke && stroke !== "none" ? stroke : fill;
}

// Typed so the `as const` defaults object carries `shape` as `ActiveShape`.
const defaultLineShape: ActiveShape<LineDrawShapeProps, SVGPathElement> = LineDrawShape;

export const lineDefaultProps = {
  activeDot: true,
  animateNewValues: true,
  connectNulls: false,
  dot: true,
  hide: false,
  xAxisId: 0,
  yAxisId: 0,
  type: "linear",
  isAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 1500,
  animationEasing: "ease",
  animationInterpolateFn: defaultLineAnimateItems,
  animationMatchBy: matchByIndex,
  label: false,
  legendType: "line",
  shape: defaultLineShape,
  zIndex: DefaultZIndexes.line,
} as const;

export const Line = (props: LineProps): JSX.Element => {
  const store = useAppStore();
  // The props as the user wrote them. From here on, `fill` is a color.
  const outsideProps = merge(omit(props, "fill"), {
    get fill(): string | undefined {
      return splitFill(props.fill).color;
    },
  });
  const rechartsTheme = useRechartsTheme();
  const effectiveDataKey = useEffectiveDataKey({
    get dataKey() {
      return outsideProps.dataKey;
    },
    get xAxisId() {
      return outsideProps.xAxisId ?? lineDefaultProps.xAxisId;
    },
    get yAxisId() {
      return outsideProps.yAxisId ?? lineDefaultProps.yAxisId;
    },
  });
  const themeSelector = useGraphicalItemIdentity(effectiveDataKey, outsideProps);
  const resolveLabelTheme = useSeriesLabelThemeResolver(themeSelector);
  const themedStyles = useBackwardsCompatibleTheme<ColorStyles2D>(
    themeSelector,
    () => outsideProps,
    defaultLegacyThemeProps,
  );
  const unthemedColors = useUnthemedColors(outsideProps);
  const themedActiveStyles = useThemedActiveStyles(themeSelector, outsideProps);
  const merged = resolveDefaultProps(
    merge(outsideProps, {
      get dataKey() {
        return effectiveDataKey();
      },
      // with a theme, a line without dots has no dot in its legend icon either
      get legendType() {
        return (
          outsideProps.legendType ??
          getNoDotsLegendType(outsideProps.dot ?? lineDefaultProps.dot, rechartsTheme() != null)
        );
      },
      get fill() {
        return themedStyles().fill;
      },
      get fillOpacity() {
        return themedStyles().fillOpacity;
      },
      get stroke() {
        return themedStyles().stroke;
      },
      get strokeOpacity() {
        return themedStyles().strokeOpacity;
      },
      get strokeWidth() {
        return themedStyles().strokeWidth;
      },
      get strokeDasharray() {
        return themedStyles().strokeDasharray;
      },
    }),
    lineDefaultProps,
  );
  const dotFill = (): string | undefined =>
    outsideProps.fill ??
    (rechartsTheme() == null
      ? merged.fill
      : getDotFillFromTheme(merged.stroke, themedStyles().fill));
  const labelColors = useSeriesDataLabelColors(() => merged.stroke);
  const isPanorama = useIsPanorama();
  const layout = useCartesianChartLayout();
  const id = useUniqueId("recharts-line", () => props.id);

  if (store != null) {
    registerInStore<LineSettings>(
      () => ({
        id,
        type: "line",
        isPanorama,
        data: trackData(merged.data),
        dataKey: merged.dataKey,
        xAxisId: merged.xAxisId,
        yAxisId: merged.yAxisId,
        zAxisId: 0,
        hide: merged.hide,
      }),
      {
        add: (next) => store.actions.graphicalItems.addCartesianGraphicalItem(next),
        replace: (prev, next) =>
          store.actions.graphicalItems.replaceCartesianGraphicalItem({ prev, next }),
        remove: (prev) => store.actions.graphicalItems.removeCartesianGraphicalItem(prev),
      },
    );
  }

  const points = useAppSelector((state) =>
    selectLinePoints(state, merged.xAxisId, merged.yAxisId, isPanorama, id),
  );

  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => ({
    dataDefinedOnItem: trackData(merged.data),
    getPosition: noop,
    settings: {
      stroke: merged.stroke,
      strokeWidth: merged.strokeWidth,
      fill: merged.fill,
      dataKey: merged.dataKey,
      nameKey: undefined,
      name: getTooltipNameProp(merged.name, merged.dataKey),
      hide: merged.hide,
      type: merged.tooltipType,
      color: merged.stroke,
      unit: merged.unit,
      formatter: merged.formatter,
      graphicalItemId: id,
      ignoreDataEntryColors: true,
    },
  }));

  // Legend payload entry for this line.
  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() => [
    {
      inactive: merged.hide,
      dataKey: merged.dataKey,
      type: merged.legendType,
      // the same colors as the dots get
      dot: getLegendPayloadDot(
        merged.dot,
        { fill: dotFill(), stroke: merged.stroke },
        rechartsTheme() != null,
      ),
      color: merged.stroke,
      value: getTooltipNameProp(merged.name, merged.dataKey),
      payload: {
        activeDot: merged.activeDot,
        animateNewValues: merged.animateNewValues,
        animationBegin: merged.animationBegin,
        animationDuration: merged.animationDuration,
        animationEasing: merged.animationEasing,
        connectNulls: merged.connectNulls,
        dataKey: merged.dataKey,
        dot: merged.dot,
        fill: merged.fill,
        fillOpacity: merged.fillOpacity,
        hide: merged.hide,
        id: merged.id,
        isAnimationActive: merged.isAnimationActive,
        label: merged.label,
        legendType: merged.legendType,
        name: merged.name,
        shape: merged.shape,
        stroke: merged.stroke,
        strokeDasharray: merged.strokeDasharray,
        strokeOpacity: merged.strokeOpacity,
        strokeWidth: merged.strokeWidth,
        type: merged.type,
        xAxisId: merged.xAxisId,
        yAxisId: merged.yAxisId,
        zIndex: merged.zIndex,
      },
    },
  ]);

  // Entrance animation: the curve "draws" via stroke-dasharray (the `d` is morphed
  // by AnimatedItems on a data change, but the entrance reveal itself is dash-only).
  // The new v3.9 engine drives this through <AnimatedItems> + <LineDrawShape>:
  //   - `previousItemsRef` holds the last visible point frame so a re-animation
  //     (data change) tweens from where the line currently is (managed by
  //     useAnimationStartSnapshot inside AnimatedItems).
  //   - `useAnimatedLineLength` tracks the monotonically-growing visible length so a
  //     mid-animation data change continues the dash from the furthest length drawn
  //     (recharts' startingLengthRef / maxAnimatedLengthRef) and returns null once
  //     full (no entrance dasharray needed).
  //   - `totalLength` is measured off the rendered path (in an effect, NOT a ref —
  //     refs fire before the dynamic `d` lands, where getTotalLength() is 0).
  const [totalLength, setTotalLength] = createSignal(0);
  let curveEl: SVGPathElement | undefined;
  const forwardPathRef = (el: SVGPathElement): void => {
    curveEl = el;
  };
  const previousPointsRef: MutableRef<ReadonlyArray<LinePointItem> | null | undefined> = {
    current: null,
  };
  const animatedLineLength = useAnimatedLineLength();

  const { needClip } = useNeedsClip(
    () => merged.xAxisId,
    () => merged.yAxisId,
  );
  const plotArea = usePlotArea();
  // Line is only ever horizontal | vertical (the render Show below cannot mount in
  // any other layout); coerce for the AnimatedItems layout prop.
  const cartesianLayout = (): CartesianLayout =>
    layout() === "vertical" ? "vertical" : "horizontal";

  // One LabelList entry per data point: a zero-size viewBox at the point's (x, y).
  // recharts does not pass parentViewBox here (labels can escape) — mirrored.
  // Lazy: without a LabelList nothing reads the data points.
  const labelListEntries = createMemo<ReadonlyArray<CartesianLabelListEntry>>(
    () => {
      const pts = points();
      if (pts == null) {
        return [];
      }
      return pts.map((point): CartesianLabelListEntry => {
        const viewBox: TrapezoidViewBox = {
          x: point.x ?? 0,
          y: point.y ?? 0,
          width: 0,
          lowerWidth: 0,
          upperWidth: 0,
          height: 0,
        };
        return {
          ...viewBox,
          value: point.value,
          payload: point.payload,
          viewBox,
          parentViewBox: undefined,
          fill: undefined,
        };
      });
    },
    { lazy: true },
  );
  // Labels are hidden while the entrance animation runs and shown once it ends
  // (matching recharts: showLabels = !isAnimating).
  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks(
    () => props.onAnimationStart?.(),
    () => props.onAnimationEnd?.(),
  );
  const labelContextEntries = () => (isAnimating() ? undefined : labelListEntries());

  // Measure on data change AND on animation start/end (showLabels flips): a
  // data-change morph alters the path geometry per frame, so the length taken
  // at the morph's first frame is the OLD curve's; re-measuring once the final
  // frame committed (effects run after render effects in the flush) gives the
  // settled dasharray the new curve's true length — mirroring recharts, which
  // recomputes totalLength on the post-animation re-render.
  createEffect(
    () => ({ points: points(), showLabels: !isAnimating() }),
    () => {
      if (curveEl?.getTotalLength == null) {
        return;
      }
      let length = 0;
      try {
        length = curveEl.getTotalLength() || 0;
      } catch {
        return; // getTotalLength can throw on detached/empty paths — keep the last value.
      }
      setTotalLength(length);
    },
  );

  // Raw user event handlers forwarded to the curve. recharts' StaticCurve spreads
  // `svgPropertiesAndEvents(others)` onto the curve and Curve rewraps them props-first
  // via `adaptEventHandlers`; we forward the raw handlers and let Curve do the wrap.
  const eventHandlers = createMemo(() => pickEventHandlers(props));

  // When the dots are NOT clipped to the dot bounding box (clipDot false), recharts
  // emits a wider `clipPath-dots-` rect (plot area expanded by the dot size) and the
  // Dots wrapper references it; clipDot true reuses the graphical-item clip path.
  const dotsClip = (): { clipDot: boolean; dotSize: number } => {
    const { r, strokeWidth } = getRadiusAndStrokeWidthFromDot(merged.dot);
    return { clipDot: isClipDot(merged.dot), dotSize: r * 2 + strokeWidth };
  };
  const curveClipPath = createMemo(() => (needClip() ? `url(#clipPath-${id})` : undefined));
  const activePointsClipPath = (): string | undefined =>
    needClip() ? `url(#clipPath-${dotsClip().clipDot ? "" : "dots-"}${id})` : undefined;
  // recharts emits the plot-area width/height as raw DOM attributes on the curve path and the dots.
  // Without the id: it would be repeated on every dot.
  const propsWithoutId = omit(merged, "id");
  const svgProps = createMemo(() => ({
    ...pickSvgPropertiesKeepCase(propsWithoutId),
    width: plotArea()?.width,
    height: plotArea()?.height,
  }));
  const dotBaseProps = createMemo<DotsDotProps>(() => ({
    ...svgProps(),
    fill: dotFill(),
  }));
  // Guard for shouldUpdatePreviousRef: don't commit the previous-points ref before
  // the SVG path length has been measured (recharts gates on `t > 0 && totalLength
  // > 0`). totalLength() is read untracked — this is called from the animation
  // render-prop where reactive subscription would be a write-in-computation.
  const shouldUpdatePreviousRef = (animationElapsedTime: number): boolean =>
    animationElapsedTime > 0 && untrack(totalLength) > 0;

  return (
    <>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
      <SetLegendPayload id={id} legendPayload={legendPayload()} />
      <DataLabelThemeContextProvider value={resolveLabelTheme}>
        <DataLabelColorsContextProvider value={labelColors}>
          <SetLabelListClipArea xAxisId={merged.xAxisId} yAxisId={merged.yAxisId}>
            <Show when={!merged.hide && points()}>
              {(pts) => (
                <ZIndexLayer zIndex={merged.zIndex}>
                  <Layer
                    class={merged.class == null ? "recharts-line" : `recharts-line ${merged.class}`}
                  >
                    <Show when={needClip()}>
                      <defs>
                        <GraphicalItemClipPath
                          clipPathId={id}
                          xAxisId={merged.xAxisId}
                          yAxisId={merged.yAxisId}
                        />
                        <Show when={!dotsClip().clipDot && plotArea()}>
                          {(area) => (
                            <clipPath id={`clipPath-dots-${id}`}>
                              <rect
                                x={area().x - dotsClip().dotSize / 2}
                                y={area().y - dotsClip().dotSize / 2}
                                width={area().width + dotsClip().dotSize}
                                height={area().height + dotsClip().dotSize}
                              />
                            </clipPath>
                          )}
                        </Show>
                      </defs>
                    </Show>
                    <CartesianLabelListContextProvider value={labelContextEntries}>
                      <AnimatedItems
                        animationInput={pts()}
                        animationIdPrefix="recharts-line-"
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
                        shouldUpdatePreviousRef={shouldUpdatePreviousRef}
                        layout={cartesianLayout()}
                        renderFrame={(frame) => {
                          const drawing = createMemo(() => {
                            const { animationElapsedTime } = frame();
                            // Detect a data change (ref-compare) before measuring the visible
                            // length, so a mid-animation data swap resumes the dash from the
                            // furthest length already drawn.
                            animatedLineLength.markDataChange(untrack(pts));
                            const animationActive = isAnimating() || animationElapsedTime < 1;
                            /*
                             * The final frame (animationElapsedTime=1) renders in the same batch as onAnimationEnd,
                             * so isAnimating is already false. It must still reach getVisibleLength, or the hook never
                             * learns that the line is fully drawn and the next data update draws it in again.
                             */
                            const lineLength =
                              animationActive || animationElapsedTime >= 1
                                ? animatedLineLength.getVisibleLength(
                                    animationElapsedTime,
                                    untrack(totalLength),
                                  )
                                : null;
                            return {
                              animationActive,
                              visibleLength: animationActive ? lineLength : null,
                            };
                          });
                          const shapeProps = (): LineDrawShapeProps => ({
                            ...svgProps(),
                            ...eventHandlers(),
                            fill: "none",
                            class: "recharts-line-curve",
                            id,
                            clipPath: curveClipPath(),
                            points: frame().items,
                            type: merged.type,
                            layout: layout(),
                            connectNulls: merged.connectNulls,
                            strokeDasharray: merged.strokeDasharray,
                            animationElapsedTime: frame().animationElapsedTime,
                            isAnimating: drawing().animationActive,
                            isEntrance: merged.animateNewValues ? frame().isEntrance : false,
                            visibleLength: drawing().visibleLength,
                            forwardPathRef,
                          });
                          return (
                            <>
                              {/* a single point is a lone dot, no line */}
                              <Show when={frame().items.length > 1}>
                                <Shape<LineDrawShapeProps, SVGPathElement>
                                  option={merged.shape}
                                  DefaultShape={LineDrawShape}
                                  shapeProps={shapeProps()}
                                />
                              </Show>
                              {/* Dots live inside the animation frame (recharts StaticCurve
                                renders them from stepData), so a data-change morph moves
                                the dots with the curve. */}
                              <Dots
                                points={frame().items}
                                dot={merged.dot}
                                class="recharts-line-dots"
                                dotClass="recharts-line-dot"
                                dataKey={merged.dataKey}
                                needClip={needClip()}
                                clipPathId={id}
                                baseProps={dotBaseProps()}
                                unthemedColors={unthemedColors()}
                              />
                            </>
                          );
                        }}
                      />
                      <LabelListFromLabelProp label={merged.label} />
                    </CartesianLabelListContextProvider>
                  </Layer>
                  <ActivePoints
                    activeDot={merged.activeDot}
                    points={pts()}
                    mainColor={merged.stroke}
                    itemDataKey={merged.dataKey}
                    clipPath={activePointsClipPath()}
                    themedActiveStyles={themedActiveStyles()}
                  />
                </ZIndexLayer>
              )}
            </Show>
            {/* Provide the item's id + data/axes to children (ErrorBar/LabelList).
              Rendered independently of the points, so that ErrorBar registers and can extend
              the axis domain before the curve draws. */}
            <Show when={!merged.hide}>
              <RegisterGraphicalItemId type="line" id={id}>
                {() => (
                  <SetErrorBarContext
                    xAxisId={merged.xAxisId}
                    yAxisId={merged.yAxisId}
                    data={points() ?? []}
                    dataPointFormatter={lineErrorBarFormatter}
                    errorBarOffset={0}
                    clipPath={curveClipPath()}
                  >
                    <CartesianLabelListContextProvider value={labelContextEntries}>
                      {props.children}
                    </CartesianLabelListContextProvider>
                  </SetErrorBarContext>
                )}
              </RegisterGraphicalItemId>
            </Show>
          </SetLabelListClipArea>
        </DataLabelColorsContextProvider>
      </DataLabelThemeContextProvider>
    </>
  );
};
