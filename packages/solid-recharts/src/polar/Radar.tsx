// Ported from recharts 3.11.3 src/polar/Radar.tsx.
//
// Solid deviations:
//  - Registration goes through `registerInStore` (matched by id) instead of effect-dispatch components.
//  - Element-form shape / dot / activeDot are N/A: Solid has no cloneElement.
import { type Accessor, createEffect, createMemo, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import { useIsPanorama } from "../context/PanoramaContext";
import { useUniqueId } from "../util/useUniqueId";
import { useEffectiveDataKey } from "../util/useEffectiveDataKey";
import { usePolarChartLayout } from "../context/chartLayoutContext";
import {
  AnimatedItems,
  type AnimatedItemsFrame,
  type AnimationInterpolateFn,
  useAnimationCallbacks,
} from "../animation/AnimatedItems";
import { matchAnimationItems, matchByIndex, type AnimationMatchByProp } from "../animation/matchBy";
import { useAnimationStartSnapshot, type MutableRef } from "../animation/useAnimationStartSnapshot";
import type { EasingInput } from "../animation/easing";
import { Layer } from "../container/Layer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import { Polygon } from "../shape/Polygon";
import { Shape } from "../util/ActiveShapeUtils";
import { getDotSymbol, getLegendPayloadDot } from "../shape/DotSymbol";
import { Dots, type DotsDotProps } from "../component/Dots";
import { ActivePoints } from "../component/ActivePoints";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
  type ImplicitLabelListType,
  LabelListFromLabelProp,
} from "../component/LabelList";
import { selectRadarPoints } from "../state/selectors/radarSelectors";
import { RadarSettings } from "../state/types/RadarSettings";
import { ChartData } from "../state/chartDataSlice";
import {
  ActiveDotType,
  ActiveShape,
  AnimationDuration,
  DataKey,
  DotType,
  LegendType,
  PolarLayout,
  TooltipType,
} from "../util/types";
import { polarToCartesian } from "../util/PolarUtils";
import { interpolate, isNullish, noop } from "../util/DataUtils";
import { getTooltipNameProp, getValueByDataKey } from "../util/ChartUtils";
import { RechartsScale } from "../util/scale/RechartsScale";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import type { AxisRange } from "../state/selectors/axisSelectors";
import { SetPolarLegendPayload } from "../state/SetLegendPayload";
import { LegendPayload } from "../component/DefaultLegendContent";
import { TooltipPayloadConfiguration } from "../state/tooltipSlice";
import { registerInStore } from "../state/registerInStore";
import type { RechartsFill } from "../fill/RechartsFill";
import {
  FillObjectDefinition,
  getFillUrl,
  getSeriesFillId,
  splitFill,
} from "../fill/fillDefinitions";
import { useThemedActiveStyles } from "../theme/activeStyles";
import { useUnthemedColors } from "../theme/dataEntryStyles";
import {
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  useSeriesDataLabelColors,
  useSeriesLabelThemeResolver,
} from "../theme/labelTheme";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import type { ColorStyles2D } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import {
  useGraphicalItemIdentity,
  useGraphicalItemThemeFill,
} from "../theme/useGraphicalItemIdentity";
import { pickEventHandlers } from "../util/adaptEventHandlers";
import { pickSvgProps } from "../util/pickSvgProps";
import { resolvePartialDefaultProps } from "../util/resolveDefaultProps";
import type { CamelSvgProps } from "../util/svgPropertiesNoEvents";

/** recharts: stroke (if not "none") wins as the legend/tooltip color, else fill. */
const getLegendItemColor = (
  stroke: string | undefined,
  fill: string | undefined,
): string | undefined => (stroke != null && stroke !== "none" ? stroke : fill);

export interface RadarPoint {
  x: number;
  y: number;
  cx?: number;
  cy?: number;
  angle: number;
  radius?: number;
  value?: unknown;
  payload?: unknown;
  name?: string | number;
}

export type RadiusAxisForRadar = { scale: RechartsScale };
export type AngleAxisForRadar = {
  scale: RechartsScale;
  type: "number" | "category";
  dataKey: DataKey<unknown> | undefined;
  cx: number;
  cy: number;
  range: AxisRange;
};

type RadarMouseEvent = MouseEvent & { currentTarget: SVGPolygonElement; target: Element };

export type RadarComposedData = {
  points: RadarPoint[];
  baseLinePoints: RadarPoint[];
  isRange: boolean;
};

export function computeRadarPoints({
  radiusAxis,
  angleAxis,
  displayedData,
  dataKey,
  bandSize,
}: {
  radiusAxis: RadiusAxisForRadar;
  angleAxis: AngleAxisForRadar;
  displayedData: ChartData;
  dataKey: DataKey<unknown> | undefined;
  bandSize: number;
}): RadarComposedData {
  const { cx, cy } = angleAxis;
  let isRange = false;
  const points: RadarPoint[] = [];
  // scaleBand reverses the values it emits for a descending range, so only a descending range needs
  // the band offset that lands the first category on startAngle, same as angle axis ticks.
  const isDescending = angleAxis.range[0] > angleAxis.range[1];
  const angleBandSize = angleAxis.type !== "number" && isDescending ? (bandSize ?? 0) : 0;

  displayedData.forEach((entry, i) => {
    const name = getValueByDataKey(entry, angleAxis.dataKey, i);
    const value: unknown = getValueByDataKey(entry, dataKey);
    const angle: number = (angleAxis.scale.map(name) ?? 0) + angleBandSize;
    const pointValue: unknown =
      value != null && Array.isArray(value) ? value[value.length - 1] : value;
    // A missing value has no position: NaN coordinates make Polygon leave a gap there and Dot skip it.
    const radius: number = isNullish(pointValue) ? NaN : (radiusAxis.scale.map(pointValue) ?? 0);

    if (value != null && Array.isArray(value) && value.length >= 2) {
      isRange = true;
    }

    points.push({
      ...polarToCartesian(cx, cy, radius, angle),
      name: typeof name === "string" || typeof name === "number" ? name : undefined,
      value,
      cx,
      cy,
      radius,
      angle,
      payload: entry,
    });
  });

  const baseLinePoints: RadarPoint[] = [];
  if (isRange) {
    points.forEach((point) => {
      if (point.value != null && Array.isArray(point.value)) {
        const baseValue: unknown = point.value[0];
        const radius: number = isNullish(baseValue) ? NaN : (radiusAxis.scale.map(baseValue) ?? 0);
        baseLinePoints.push({
          ...point,
          radius,
          ...polarToCartesian(cx, cy, radius, point.angle),
        });
      } else {
        baseLinePoints.push(point);
      }
    });
  }

  return { points, isRange, baseLinePoints };
}

// Default per-frame interpolation for Radar points (the `animationInterpolateFn` the
// new AnimatedItems engine drives). Mirrors recharts 3.9 `defaultRadarAnimateItems`:
// matched points tween x/y between prev/next; added points grow from the (cx,cy)
// center; removed points are dropped immediately (no shrink, unlike Bar).
export const defaultRadarAnimateItems: AnimationInterpolateFn<RadarPoint, PolarLayout> = (
  items,
  t,
) => {
  if (items == null) return [];
  if (t === 1) {
    return items.flatMap((item) => (item.status === "removed" ? [] : [item.next]));
  }
  return items.flatMap((item): RadarPoint[] => {
    if (item.status === "removed") return [];
    if (item.status === "matched") {
      return [
        {
          ...item.next,
          x: interpolate(item.prev.x, item.next.x, t),
          y: interpolate(item.prev.y, item.next.y, t),
        },
      ];
    }
    // added: animate from center
    const { next } = item;
    return [
      {
        ...next,
        x: interpolate(next.cx ?? next.x, next.x, t),
        y: interpolate(next.cy ?? next.y, next.y, t),
      },
    ];
  });
};

// SVG presentation props that the Radar passes to its polygon, minus the ones it redeclares below.
type RadarSvgAttributes = Omit<
  CamelSvgProps<JSX.PolygonSVGAttributes<SVGPolygonElement>>,
  | `on${string}`
  | "children"
  | "class"
  | "id"
  | "name"
  | "points"
  | "ref"
  | "style"
  | keyof ColorStyles2D
>;

/** Props passed to a custom polygon `shape` render prop. */
export interface RadarShapeProps extends RadarSvgAttributes, ColorStyles2D {
  id?: string;
  name?: string | number;
  dataKey?: DataKey<unknown>;
  style?: JSX.CSSProperties;
  points: ReadonlyArray<RadarPoint>;
  baseLinePoints?: ReadonlyArray<RadarPoint> | undefined;
  isRange?: boolean;
  connectNulls?: boolean;
}

export interface RadarProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends RadarSvgAttributes, Omit<ColorStyles2D, "fill"> {
  angleAxisId?: string | number;
  radiusAxisId?: string | number;
  dataKey?: DataKey<DataPointType, DataValueType>;
  name?: string | number;
  /**
   * The fill of the polygon. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient.
   *
   * @since 3.11 accepts a fill object
   */
  fill?: string | RechartsFill;
  style?: JSX.CSSProperties;
  connectNulls?: boolean;
  /**
   * The type of icon in legend.
   * If set to 'none', no legend item will be rendered.
   * By default, the legend icon shows the same predefined symbol as the dots, if they use one.
   *
   * @defaultValue rect
   */
  legendType?: LegendType;
  tooltipType?: TooltipType;
  hide?: boolean;
  /** Per-point dots: boolean / props-object / function render prop. @defaultValue false */
  dot?: DotType;
  activeDot?: ActiveDotType;
  /** Per-point labels (via LabelList). @defaultValue false */
  label?: ImplicitLabelListType;
  /** Custom polygon shape (function form). */
  shape?: ActiveShape<RadarShapeProps, SVGPathElement>;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  /** Custom per-frame interpolation for the radar points (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<RadarPoint, PolarLayout>;
  /** How prev/next points are matched across data updates (v3.9). @defaultValue matchByIndex */
  animationMatchBy?: AnimationMatchByProp<RadarPoint>;
  onAnimationStart?: () => void;
  onAnimationEnd?: () => void;
  // The enter and leave handlers get the Radar props first, the others only get the event.
  onClick?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onMouseEnter?: (props: InternalRadarProps, event: RadarMouseEvent) => void;
  onMouseLeave?: (props: InternalRadarProps, event: RadarMouseEvent) => void;
  onDoubleClick?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onMouseMove?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onMouseOver?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onMouseOut?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onMouseDown?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onMouseUp?: JSX.EventHandlerUnion<SVGPolygonElement, MouseEvent>;
  onTouchStart?: JSX.EventHandlerUnion<SVGPolygonElement, TouchEvent>;
  onTouchMove?: JSX.EventHandlerUnion<SVGPolygonElement, TouchEvent>;
  onTouchEnd?: JSX.EventHandlerUnion<SVGPolygonElement, TouchEvent>;
  /**
   * Z-Index of this component and its children; the higher, the more on top.
   * @defaultValue 100 (DefaultZIndexes.area)
   */
  zIndex?: number;
  id?: string;
  class?: string;
  /** Children, such as `<LabelList>`, rendered within the contexts of the Radar. */
  children?: JSX.Element;
}

const themedStyleKeys = [
  "stroke",
  "strokeWidth",
  "strokeOpacity",
  "strokeDasharray",
  "fillOpacity",
] as const;

// Matches recharts' defaultRadarProps: NO fill/stroke defaults (the user supplies
// them; an unset fill renders as no `fill` attribute, like recharts).
export const radarDefaultProps = {
  activeDot: true,
  dot: false,
  label: false,
  angleAxisId: 0,
  radiusAxisId: 0,
  hide: false,
  isAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 1500,
  animationEasing: "ease",
  animationInterpolateFn: defaultRadarAnimateItems,
  animationMatchBy: matchByIndex,
  legendType: "rect",
  zIndex: DefaultZIndexes.area,
} as const satisfies Partial<RadarProps>;

/** The props that the `onMouseEnter` and `onMouseLeave` handlers receive. */
export type InternalRadarProps = Omit<RadarProps, "children" | "fill"> &
  RadarComposedData & { fill?: string };

export function Radar<DataPointType = Record<string, unknown>, DataValueType = unknown>(
  props: RadarProps<DataPointType, DataValueType>,
): JSX.Element {
  const store = useAppStore();
  // The colors as the user wrote them. From here on, `fill` is the base color.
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
    radarDefaultProps,
    omit(props, "fill"),
    resolvePartialDefaultProps<object>(props, radarDefaultProps),
  );
  const rechartsTheme = useRechartsTheme();
  const effectiveDataKey = useEffectiveDataKey(resolved);
  const graphicalItemThemeSelector = useGraphicalItemIdentity(effectiveDataKey, explicitProps);
  const themeFillObject = useGraphicalItemThemeFill(effectiveDataKey, explicitProps);
  const fillObject = createMemo<RechartsFill | undefined>(
    () => splitFill(props.fill).fillObject ?? themeFillObject(),
  );
  const resolveLabelTheme = useSeriesLabelThemeResolver(graphicalItemThemeSelector);
  const unthemedColors = useUnthemedColors(explicitProps);
  const themedActiveStyles = useThemedActiveStyles(graphicalItemThemeSelector, explicitProps);
  const styles = useBackwardsCompatibleTheme<ColorStyles2D>(
    graphicalItemThemeSelector,
    () => explicitProps,
    undefined,
  );
  const merged = merge(omit(resolved, "dataKey", "legendType", ...themedStyleKeys), {
    get dataKey() {
      return effectiveDataKey();
    },
    // the legend shows the same symbol as the dots, unless legendType says otherwise
    get legendType(): LegendType {
      return props.legendType ?? getDotSymbol(props.dot) ?? radarDefaultProps.legendType;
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
  const mainColor = (): string | undefined => getLegendItemColor(merged.stroke, merged.fill);
  const dotFill = (): string | undefined =>
    explicitProps.fill ?? (rechartsTheme() == null ? merged.fill : mainColor());
  const labelColors = useSeriesDataLabelColors(mainColor);
  const isPanorama = useIsPanorama();
  const id = useUniqueId("recharts-radar", () => props.id);

  if (store != null) {
    registerInStore<RadarSettings>(
      () => ({
        id,
        type: "radar",
        // Radar has no own data prop — it always reads the chart data.
        data: undefined,
        dataKey: merged.dataKey,
        hide: merged.hide,
        angleAxisId: merged.angleAxisId,
        radiusAxisId: merged.radiusAxisId,
      }),
      {
        add: (next) => store.actions.graphicalItems.addPolarGraphicalItem(next),
        replace: (prev, next) =>
          store.actions.graphicalItems.replacePolarGraphicalItem({ prev, next }),
        remove: (prev) => store.actions.graphicalItems.removePolarGraphicalItem(prev),
      },
    );
  }

  const radar = useAppSelector((state) =>
    selectRadarPoints(state, merged.radiusAxisId, merged.angleAxisId, isPanorama, id),
  );

  const layerClass = (): string =>
    ["recharts-radar", merged.class].filter((c): c is string => Boolean(c)).join(" ");

  // Radar is an axis-type tooltip item: it registers an entry (so the axis tooltip
  // can resolve its value) but does NOT carry per-point dataDefinedOnItem.
  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => ({
    dataDefinedOnItem: undefined,
    getPosition: noop,
    settings: {
      stroke: merged.stroke,
      strokeWidth: merged.strokeWidth,
      fill: merged.fill,
      nameKey: undefined,
      dataKey: merged.dataKey,
      name: getTooltipNameProp(merged.name, merged.dataKey),
      hide: merged.hide,
      type: merged.tooltipType,
      color: mainColor(),
      unit: "",
      graphicalItemId: id,
      ignoreDataEntryColors: true,
    },
  }));

  // Reading `children` would create them again.
  const propsWithoutChildren = omit(merged, "children");
  const getInternalProps = (): InternalRadarProps => ({
    ...propsWithoutChildren,
    id,
    points: radar()?.points ?? [],
    baseLinePoints: radar()?.baseLinePoints ?? [],
    isRange: radar()?.isRange ?? false,
  });
  const polygonMouseHandlers = {
    onMouseEnter: (event: RadarMouseEvent): void =>
      merged.onMouseEnter?.(getInternalProps(), event),
    onMouseLeave: (event: RadarMouseEvent): void =>
      merged.onMouseLeave?.(getInternalProps(), event),
  };

  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() => [
    {
      inactive: merged.hide,
      dataKey: merged.dataKey,
      type: merged.legendType,
      // Radar keeps its default legend icons with a theme too, only a dot symbol changes them
      dot: getLegendPayloadDot(merged.dot, { fill: dotFill(), stroke: merged.stroke }, false),
      color: mainColor(),
      fill: fillObject(),
      value: getTooltipNameProp(merged.name, merged.dataKey),
      payload: { ...propsWithoutChildren },
    },
  ]);

  // RadarPoint is structurally a Coordinate ({x,y}+extras), so the arrays pass
  // straight to <Polygon> with no assertion.
  const baseLine = (): ReadonlyArray<RadarPoint> | undefined => {
    const r = radar();
    return r?.isRange ? r.baseLinePoints : undefined;
  };

  const activeRadarPoints = createMemo((): ReadonlyArray<RadarPoint> | undefined =>
    merged.hide ? undefined : radar()?.points,
  );

  // Without the paint: the dots take the color, and the polygon takes the pattern or gradient.
  const baseProps = createMemo(() => pickSvgProps(merged));
  const paint = (): string | undefined =>
    fillObject() == null ? merged.fill : getFillUrl(getSeriesFillId(id));
  const eventHandlers = createMemo(() => pickEventHandlers(props));
  const dotBaseProps = createMemo<DotsDotProps>(() => ({ ...baseProps(), fill: dotFill() }));

  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks(
    () => props.onAnimationStart?.(),
    () => props.onAnimationEnd?.(),
  );
  // Cartesian label entries: each label sits at the point of its vertex. Hidden while animating.
  // Lazy: without labels nothing reads the points.
  const labelListEntries = createMemo<ReadonlyArray<CartesianLabelListEntry> | undefined>(
    () =>
      isAnimating()
        ? undefined
        : activeRadarPoints()?.map((point): CartesianLabelListEntry => {
            const viewBox = {
              x: point.x,
              y: point.y,
              width: 0,
              lowerWidth: 0,
              upperWidth: 0,
              height: 0,
            };
            return {
              ...viewBox,
              value: point.value ?? "",
              payload: point.payload,
              parentViewBox: undefined,
              viewBox,
              fill: undefined,
            };
          }),
    { lazy: true },
  );

  // The latest visible frames, so that a data change animates from where the polygon currently is.
  const previousItemsRef: MutableRef<ReadonlyArray<RadarPoint> | null | undefined> = {
    current: null,
  };
  const previousBaseLinePointsRef: MutableRef<ReadonlyArray<RadarPoint> | null | undefined> = {
    current: null,
  };
  const polarLayout = usePolarChartLayout();
  const baseLineSnapshot = useAnimationStartSnapshot<ReadonlyArray<RadarPoint> | null | undefined>(
    activeRadarPoints,
    previousBaseLinePointsRef,
  );
  // Same as AnimatedItems does for the polygon: a Radar that appears again starts from the center.
  createEffect(
    () => activeRadarPoints() == null,
    (isGone) => {
      if (isGone) {
        previousBaseLinePointsRef.current = null;
      }
    },
  );
  const baseLineAnimationItems = createMemo(() =>
    matchAnimationItems(baseLineSnapshot.startValue() ?? null, baseLine(), merged.animationMatchBy),
  );

  const renderPolygon = (
    frame: Accessor<AnimatedItemsFrame<RadarPoint>>,
    layout: Accessor<PolarLayout>,
  ): JSX.Element => {
    // The baseline shares the clock of the polygon.
    const stepBaseLinePoints = createMemo(() => {
      const { animationElapsedTime } = frame();
      const step =
        animationElapsedTime === 1
          ? baseLine()
          : merged.animationInterpolateFn(baseLineAnimationItems(), animationElapsedTime, layout());
      baseLineSnapshot.syncStepValue(step, animationElapsedTime);
      return step;
    });
    return (
      <Layer class="recharts-radar-polygon">
        {typeof merged.shape === "function" ? (
          <Shape<RadarShapeProps, SVGPathElement>
            option={merged.shape}
            DefaultShape={() => null}
            shapeProps={{
              ...baseProps(),
              ...eventHandlers(),
              id,
              name: merged.name,
              dataKey: merged.dataKey,
              fill: paint(),
              points: frame().items,
              baseLinePoints: stepBaseLinePoints(),
              isRange: baseLine() != null,
              connectNulls: merged.connectNulls,
            }}
          />
        ) : (
          <Polygon
            {...baseProps()}
            {...eventHandlers()}
            {...polygonMouseHandlers}
            // recharts spreads svgPropertiesAndEvents(props), the resolved id included, onto the
            // default polygon (the dots drop it).
            id={id}
            fill={paint()}
            points={frame().items}
            baseLinePoints={stepBaseLinePoints()}
            connectNulls={merged.connectNulls}
          />
        )}
        <Dots
          points={frame().items}
          dot={merged.dot}
          class="recharts-radar-dots"
          dotClass="recharts-radar-dot"
          dataKey={merged.dataKey}
          baseProps={dotBaseProps()}
          unthemedColors={unthemedColors()}
        />
      </Layer>
    );
  };

  return (
    <>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
      <SetPolarLegendPayload id={id} legendPayload={legendPayload()} />
      <DataLabelThemeContextProvider value={resolveLabelTheme}>
        <DataLabelColorsContextProvider value={labelColors}>
          <Show when={activeRadarPoints()}>
            {(points) => (
              <ZIndexLayer zIndex={merged.zIndex}>
                <Layer class={layerClass()}>
                  <Show when={fillObject()}>
                    {(seriesFill) => (
                      <defs>
                        <FillObjectDefinition
                          id={getSeriesFillId(id)}
                          fillObject={seriesFill()}
                          color={merged.fill}
                        />
                      </defs>
                    )}
                  </Show>
                  <CartesianLabelListContextProvider value={labelListEntries}>
                    <Show when={polarLayout()}>
                      {(layout) => (
                        <AnimatedItems
                          animationInput={points()}
                          animationIdPrefix="recharts-radar-"
                          items={points()}
                          previousItemsRef={previousItemsRef}
                          isAnimationActive={merged.isAnimationActive}
                          animationBegin={merged.animationBegin}
                          animationDuration={merged.animationDuration}
                          animationEasing={merged.animationEasing}
                          onAnimationStart={handleAnimationStart}
                          onAnimationEnd={handleAnimationEnd}
                          animationInterpolateFn={merged.animationInterpolateFn}
                          animationMatchBy={merged.animationMatchBy}
                          layout={layout()}
                          renderFrame={(frame) => renderPolygon(frame, layout)}
                        />
                      )}
                    </Show>
                    <LabelListFromLabelProp label={merged.label} />
                    {props.children}
                  </CartesianLabelListContextProvider>
                </Layer>
              </ZIndexLayer>
            )}
          </Show>
        </DataLabelColorsContextProvider>
      </DataLabelThemeContextProvider>
      <ActivePoints
        points={activeRadarPoints()}
        mainColor={mainColor()}
        itemDataKey={merged.dataKey}
        activeDot={merged.activeDot}
        themedActiveStyles={themedActiveStyles()}
      />
    </>
  );
}
