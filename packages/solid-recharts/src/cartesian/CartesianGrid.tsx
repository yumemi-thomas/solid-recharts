// Ported from recharts 3.11.3 src/cartesian/CartesianGrid.tsx.
//
// Draws the horizontal + vertical grid lines, the alternating background
// "stripes" (horizontalFill / verticalFill), and the background fill rect.
// When neither explicit points nor a coordinate generator is supplied the grid
// SELF-GENERATES its line positions via the default coordinate generators,
// which read the axis props bundle (selectAxisPropsNeededForCartesianGridTicksGenerator)
// and run getTicks + getTicksOfAxis through getCoordinatesOfGrid.
//
// Deviation: there is no element form of `horizontal`/`vertical` (a Solid element can't be cloned):
// use the function form. The object form adds its SVG props to the lines, recharts ignores them.
import { shallowEqual } from "../util/ShallowEqual";
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createMemo, For, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector } from "../state/hooks";
import { useIsPanorama } from "../context/PanoramaContext";
import { useChartHeight, useChartWidth, useOffsetInternal } from "../context/chartLayoutContext";
import {
  type AxisPropsForCartesianGridTicksGeneration,
  selectAxisPropsNeededForCartesianGridTicksGenerator,
} from "../state/selectors/axisSelectors";
import { AxisId } from "../state/cartesianAxisSlice";
import { selectIsZoomed } from "../state/selectors/zoomSelectors";
import { useClipPathId } from "../container/ClipPathProvider";
import { isPositiveNumber } from "../util/isWellBehavedNumber";
import { isNumber, isNumOrStr } from "../util/DataUtils";
import { getTicksOfAxis } from "../util/ChartUtils";
import { getTicks } from "./getTicks";
import {
  svgPropertiesNoEvents,
  svgPropertiesNoEventsKeepCase,
} from "../util/svgPropertiesNoEvents";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import type { ChartOffsetInternal, TickItem } from "../util/types";
import { type ColorStyles2D, useThemeFillObject, withFillColor } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import type { RechartsFill } from "../fill/RechartsFill";
import { splitFill, useFillPaint, useFillPaints } from "../fill/fillDefinitions";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import {
  areScalesApproximatelyEqual,
  areValueArraysApproximatelyEqual,
} from "../util/propsAreEqual";
import { defaultCartesianAxisProps } from "./CartesianAxis";

/**
 * The props passed to a custom horizontal/vertical render-prop function (and,
 * in recharts, cloned into an element form). Matches recharts'
 * GridLineTypeFunctionProps.
 */
export type GridLineTypeFunctionProps = StringFillGridProps & {
  offset: ChartOffsetInternal;
  xAxis: AxisPropsForCartesianGridTicksGeneration | undefined;
  yAxis: AxisPropsForCartesianGridTicksGeneration | undefined;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x: number;
  y: number;
  width: number;
  height: number;
  key: string | undefined;
  index: number;
  zIndex: number;
  syncWithTicks: boolean;
  horizontalFill: string[];
  verticalFill: string[];
  horizontalPoints: ReadonlyArray<number>;
  verticalPoints: ReadonlyArray<number>;
};

export type { AxisPropsForCartesianGridTicksGeneration };

export type HorizontalCoordinatesGenerator = (
  props: {
    yAxis: AxisPropsForCartesianGridTicksGeneration | undefined;
    width: number;
    height: number;
    offset: ChartOffsetInternal;
  },
  syncWithTicks: boolean,
) => number[];

export type VerticalCoordinatesGenerator = (
  props: {
    xAxis: AxisPropsForCartesianGridTicksGeneration | undefined;
    width: number;
    height: number;
    offset: ChartOffsetInternal;
  },
  syncWithTicks: boolean,
) => number[];

export type GridLineType =
  | boolean
  | CamelSvgProps<JSX.LineSVGAttributes<SVGLineElement>>
  | ((props: GridLineTypeFunctionProps) => JSX.Element);

/** The SVG props that a grid passes on to its lines. */
type GridSvgProps = Omit<
  CamelSvgProps<JSX.LineSVGAttributes<SVGLineElement>>,
  | `on${string}`
  | "children"
  | "class"
  | "fill"
  | "height"
  | "offset"
  | "ref"
  | "strokeDasharray"
  | "width"
  | "x"
  | "x1"
  | "x2"
  | "y"
  | "y1"
  | "y2"
>;

export interface CartesianGridProps extends GridSvgProps {
  horizontal?: GridLineType;
  vertical?: GridLineType;
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeDasharray?: string | number | ReadonlyArray<number>;
  horizontalPoints?: ReadonlyArray<number>;
  verticalPoints?: ReadonlyArray<number>;
  horizontalCoordinatesGenerator?: HorizontalCoordinatesGenerator;
  verticalCoordinatesGenerator?: VerticalCoordinatesGenerator;
  /** Values (data domain) where horizontal lines will be drawn. */
  horizontalValues?: ReadonlyArray<number> | ReadonlyArray<string>;
  /** Values (data domain) where vertical lines will be drawn. */
  verticalValues?: ReadonlyArray<number> | ReadonlyArray<string>;
  xAxisId?: AxisId;
  yAxisId?: AxisId;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /**
   * If true, only the lines that correspond to the axes ticks values will be drawn.
   * If false, extra lines could be added at the min and max coordinates of each axis.
   * @defaultValue false
   */
  syncWithTicks?: boolean;
  /**
   * The background used to fill the space between grid lines: a color, or a {@link RechartsFill} object
   * with an SVG definition, such as a pattern or a gradient.
   *
   * @example <CartesianGrid fill="#ccc" />
   * @example <CartesianGrid fill={{ color: "#eee", definition: pattern(patterns.dots) }} />
   */
  fill?: string | RechartsFill;
  /** The opacity of the background fill. */
  fillOpacity?: number | string;
  /**
   * Backgrounds of the vertical stripes: colors, or {@link RechartsFill} objects such as a pattern.
   * If there are more stripes than fills, the fills start from the beginning.
   * @defaultValue []
   */
  verticalFill?: Array<string | RechartsFill>;
  /**
   * Backgrounds of the horizontal stripes: colors, or {@link RechartsFill} objects such as a pattern.
   * If there are more stripes than fills, the fills start from the beginning.
   * @defaultValue []
   */
  horizontalFill?: Array<string | RechartsFill>;
  /** Border-radius of the background rect. */
  ry?: number | string;
  zIndex?: number;
  class?: string;
}

/**
 * Grid props after the fills are resolved: `fill` is the base color, and the stripes are colors or `url(#…)`.
 */
type StringFillGridProps = Omit<CartesianGridProps, "fill" | "horizontalFill" | "verticalFill"> & {
  fill?: string;
  horizontalFill?: string[];
  verticalFill?: string[];
};

const EMPTY_POINTS: ReadonlyArray<number> = [];
const EMPTY_FILL: string[] = [];

const cartesianGridDefaults = {
  horizontal: true,
  vertical: true,
  horizontalPoints: EMPTY_POINTS,
  verticalPoints: EMPTY_POINTS,
  verticalFill: EMPTY_FILL,
  horizontalFill: EMPTY_FILL,
  syncWithTicks: false,
  xAxisId: 0,
  yAxisId: 0,
  zIndex: DefaultZIndexes.grid,
} satisfies Partial<StringFillGridProps>;

/**
 * Ported from ChartUtils.getCoordinatesOfGrid. When syncWithTicks is false this
 * appends the plot-area min/max edge coordinates if the ticks don't already
 * land on them.
 */
const getCoordinatesOfGrid = (
  ticks: ReadonlyArray<TickItem>,
  minValue: number,
  maxValue: number,
  syncWithTicks: boolean,
): number[] => {
  if (syncWithTicks) {
    return ticks.map((entry) => entry.coordinate);
  }

  let hasMin = false;
  let hasMax = false;

  const values = ticks.map((entry) => {
    if (entry.coordinate === minValue) {
      hasMin = true;
    }
    if (entry.coordinate === maxValue) {
      hasMax = true;
    }
    return entry.coordinate;
  });

  if (!hasMin) {
    values.push(minValue);
  }
  if (!hasMax) {
    values.push(maxValue);
  }

  return values;
};

/**
 * Reads fontSize/letterSpacing from an axis's `tick` prop when it is a plain style object
 * (e.g. `tick={{ fontSize: 30 }}`). Unlike CartesianAxis, the grid has no DOM to measure,
 * so function ticks are not covered.
 */
function getTickFontStyle(tick: unknown): { fontSize?: string; letterSpacing?: string } {
  if (tick == null || typeof tick !== "object") {
    return {};
  }
  const fontSize =
    "fontSize" in tick && isNumOrStr(tick.fontSize)
      ? `${tick.fontSize}`.replace(/^(\d+(\.\d+)?)$/, "$1px")
      : undefined;
  const letterSpacing =
    "letterSpacing" in tick && isNumOrStr(tick.letterSpacing)
      ? String(tick.letterSpacing)
      : undefined;
  return { fontSize, letterSpacing };
}

const defaultVerticalCoordinatesGenerator: VerticalCoordinatesGenerator = (
  { xAxis, width, height, offset },
  syncWithTicks,
) => {
  const { fontSize, letterSpacing } = getTickFontStyle(xAxis?.tick);
  return getCoordinatesOfGrid(
    getTicks(
      {
        ...defaultCartesianAxisProps,
        ...xAxis,
        ticks: getTicksOfAxis(xAxis == null ? undefined : { ...xAxis, scale: xAxis.scale }, true),
        viewBox: { x: 0, y: 0, width, height },
      },
      fontSize,
      letterSpacing,
    ),
    offset.left,
    offset.left + offset.width,
    syncWithTicks,
  );
};

const defaultHorizontalCoordinatesGenerator: HorizontalCoordinatesGenerator = (
  { yAxis, width, height, offset },
  syncWithTicks,
) => {
  const { fontSize, letterSpacing } = getTickFontStyle(yAxis?.tick);
  return getCoordinatesOfGrid(
    getTicks(
      {
        ...defaultCartesianAxisProps,
        ...yAxis,
        ticks: getTicksOfAxis(yAxis == null ? undefined : { ...yAxis, scale: yAxis.scale }, true),
        viewBox: { x: 0, y: 0, width, height },
      },
      fontSize,
      letterSpacing,
    ),
    offset.top,
    offset.top + offset.height,
    syncWithTicks,
  );
};

function areGridAxisPropsEqual(
  a: AxisPropsForCartesianGridTicksGeneration | undefined,
  b: AxisPropsForCartesianGridTicksGeneration | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (a == null || b == null) {
    return false;
  }
  return (
    a.angle === b.angle &&
    a.axisType === b.axisType &&
    a.interval === b.interval &&
    a.isCategorical === b.isCategorical &&
    a.minTickGap === b.minTickGap &&
    a.orientation === b.orientation &&
    a.realScaleType === b.realScaleType &&
    a.tick === b.tick &&
    a.tickCount === b.tickCount &&
    a.tickFormatter === b.tickFormatter &&
    a.type === b.type &&
    a.unit === b.unit &&
    areValueArraysApproximatelyEqual(a.categoricalDomain, b.categoricalDomain) &&
    areValueArraysApproximatelyEqual(a.duplicateDomain, b.duplicateDomain) &&
    areValueArraysApproximatelyEqual(a.niceTicks, b.niceTicks) &&
    areValueArraysApproximatelyEqual(a.range, b.range) &&
    areValueArraysApproximatelyEqual(a.ticks, b.ticks) &&
    // a custom scale (no realScaleType) can differ in more than its domain and range
    (a.scale === b.scale ||
      (a.realScaleType != null && areScalesApproximatelyEqual(a.scale, b.scale)))
  );
}

const defaultLegacyGridThemeProps: ColorStyles2D = {
  fill: "none",
  stroke: "#ccc",
};

export const CartesianGrid = (props: CartesianGridProps): JSX.Element => {
  const horizontalFills = useFillPaints(
    () => props.horizontalFill,
    "recharts-cartesian-grid-horizontal-fill",
  );
  const verticalFills = useFillPaints(
    () => props.verticalFill,
    "recharts-cartesian-grid-vertical-fill",
  );
  // From here on, `fill` is the base color, and the stripes are colors or `url(#…)`
  const colorProps: StringFillGridProps = merge(
    omit(props, "fill", "horizontalFill", "verticalFill"),
    {
      get fill() {
        return splitFill(props.fill).color;
      },
      get horizontalFill() {
        return props.horizontalFill == null ? undefined : horizontalFills.paints();
      },
      get verticalFill() {
        return props.verticalFill == null ? undefined : verticalFills.paints();
      },
    },
  );
  const merged = resolveDefaultProps(colorProps, cartesianGridDefaults);
  const themeProps = useBackwardsCompatibleTheme<StringFillGridProps>(
    (theme) => withFillColor(theme.grid),
    () => colorProps,
    defaultLegacyGridThemeProps,
  );
  // Without a fill of its own, the grid paints with the fill object of the theme, if there is one
  const themeFillObject = useThemeFillObject((theme) => theme.grid);
  const background = useFillPaint(
    () => props.fill ?? themeFillObject(),
    () => themeProps().fill,
    "recharts-cartesian-grid-fill",
  );

  const isPanorama = useIsPanorama();
  const isZoomed = useAppSelector(selectIsZoomed);
  const clipPathId = useClipPathId();
  const offset = useOffsetInternal();
  const chartWidth = useChartWidth();
  const chartHeight = useChartHeight();
  const xAxis = useAppSelector(
    (state) =>
      selectAxisPropsNeededForCartesianGridTicksGenerator(
        state,
        "xAxis",
        merged.xAxisId,
        isPanorama,
      ),
    areGridAxisPropsEqual,
  );
  const yAxis = useAppSelector(
    (state) =>
      selectAxisPropsNeededForCartesianGridTicksGenerator(
        state,
        "yAxis",
        merged.yAxisId,
        isPanorama,
      ),
    areGridAxisPropsEqual,
  );

  const geom = createMemo(() => {
    const o = offset();
    // NaN width/height fall through to offset just like undefined: reference uses
    // `isNumber(props.x) ? props.x : offset.x`, and isNumber(NaN) is false.
    const x = isNumber(merged.x) ? merged.x : o.left;
    const y = isNumber(merged.y) ? merged.y : o.top;
    const width = isNumber(merged.width) ? merged.width : o.width;
    const height = isNumber(merged.height) ? merged.height : o.height;

    const cw = chartWidth() ?? width;
    const ch = chartHeight() ?? height;

    // Resolve horizontal/vertical points: explicit points win, else run the
    // (default or custom) coordinate generator.
    let horizontalPoints: ReadonlyArray<number> = merged.horizontalPoints ?? [];
    if (horizontalPoints.length === 0) {
      const gen = merged.horizontalCoordinatesGenerator ?? defaultHorizontalCoordinatesGenerator;
      const hValues = merged.horizontalValues;
      const isHorizontalValues = hValues != null && hValues.length > 0;
      const ya = yAxis();
      const result = gen(
        {
          yAxis:
            ya == null
              ? undefined
              : {
                  ...ya,
                  ticks: isHorizontalValues ? hValues : ya.ticks,
                },
          width: cw,
          height: ch,
          offset: o,
        },
        isHorizontalValues ? true : Boolean(merged.syncWithTicks),
      );
      horizontalPoints = Array.isArray(result) ? result : [];
    }

    let verticalPoints: ReadonlyArray<number> = merged.verticalPoints ?? [];
    if (verticalPoints.length === 0) {
      const gen = merged.verticalCoordinatesGenerator ?? defaultVerticalCoordinatesGenerator;
      const vValues = merged.verticalValues;
      const isVerticalValues = vValues != null && vValues.length > 0;
      const xa = xAxis();
      const result = gen(
        {
          xAxis:
            xa == null
              ? undefined
              : {
                  ...xa,
                  ticks: isVerticalValues ? vValues : xa.ticks,
                },
          width: cw,
          height: ch,
          offset: o,
        },
        isVerticalValues ? true : Boolean(merged.syncWithTicks),
      );
      verticalPoints = Array.isArray(result) ? result : [];
    }

    /*
     * When zoomed, the generators place grid lines across the stretched range, so most land outside
     * the plotting area. The filter is a coarse cull so a deep zoom doesn't render hundreds of
     * invisible lines; the clip path below cuts the survivors exactly at the plot edge, whatever
     * their stroke width.
     */
    if (isZoomed()) {
      horizontalPoints = horizontalPoints.filter((p) => p >= y - 0.5 && p <= y + height + 0.5);
      verticalPoints = verticalPoints.filter((p) => p >= x - 0.5 && p <= x + width + 0.5);
    }

    return { x, y, width, height, verticalPoints, horizontalPoints, offset: o };
  });

  /** The attributes that all lines have in common. */
  const lineAttributes = createMemo(
    (): Record<string, unknown> => {
      const { x, y, width, height } = geom();
      const strokeDasharray = themeProps().strokeDasharray;
      return svgPropertiesNoEvents({
        ...themeProps(),
        strokeDasharray: Array.isArray(strokeDasharray)
          ? strokeDasharray.join(",")
          : strokeDasharray,
        fill: "none",
        x,
        y,
        width,
        height,
      });
    },
    { equals: shallowEqual },
  );

  // Compute the rounded/sorted stripe bands for the horizontal direction.
  const horizontalStripes = createMemo(
    () => {
      const g = geom();
      if (
        !merged.horizontal ||
        merged.horizontalFill == null ||
        merged.horizontalFill.length === 0
      ) {
        return [];
      }
      const points = g.horizontalPoints;
      const rounded = points.map((e) => Math.round(e + g.y - g.y)).sort((a, b) => a - b);
      if (g.y !== rounded[0]) {
        rounded.unshift(0);
      }
      const fills = merged.horizontalFill;
      return rounded
        .map((entry, i) => {
          const nextPoint = rounded[i + 1];
          const lastStripe = nextPoint == null;
          const lineHeight = lastStripe ? g.y + g.height - entry : nextPoint - entry;
          if (lineHeight <= 0) {
            return null;
          }
          return {
            y: entry,
            x: g.x,
            height: lineHeight,
            width: g.width,
            fill: fills[i % fills.length],
          };
        })
        .filter((s): s is NonNullable<typeof s> => s != null);
    },
    { equals: shallowEqual },
  );

  const verticalStripes = createMemo(
    () => {
      const g = geom();
      if (!merged.vertical || merged.verticalFill == null || merged.verticalFill.length === 0) {
        return [];
      }
      const points = g.verticalPoints;
      const rounded = points.map((e) => Math.round(e + g.x - g.x)).sort((a, b) => a - b);
      if (g.x !== rounded[0]) {
        rounded.unshift(0);
      }
      const fills = merged.verticalFill;
      return rounded
        .map((entry, i) => {
          const nextPoint = rounded[i + 1];
          const lastStripe = nextPoint == null;
          const lineWidth = lastStripe ? g.x + g.width - entry : nextPoint - entry;
          if (lineWidth <= 0) {
            return null;
          }
          return {
            x: entry,
            y: g.y,
            width: lineWidth,
            height: g.height,
            fill: fills[i % fills.length],
          };
        })
        .filter((s): s is NonNullable<typeof s> => s != null);
    },
    { equals: shallowEqual },
  );

  /** The props passed to a custom line function. */
  const lineItemProps = (
    direction: "horizontal" | "vertical",
    index: number,
    coords: { x1: number; y1: number; x2: number; y2: number },
  ): GridLineTypeFunctionProps => {
    const g = geom();
    // As in recharts, a line gets the computed points of its own direction only, and the
    // non-SVG grid props that were set.
    const { horizontalCoordinatesGenerator, verticalCoordinatesGenerator } = merged;
    const { horizontalValues, verticalValues } = merged;
    return {
      ...svgPropertiesNoEventsKeepCase({ ...themeProps() }),
      ...(merged.class != null ? { class: merged.class } : {}),
      ...(horizontalCoordinatesGenerator ? { horizontalCoordinatesGenerator } : {}),
      ...(verticalCoordinatesGenerator ? { verticalCoordinatesGenerator } : {}),
      ...(horizontalValues ? { horizontalValues } : {}),
      ...(verticalValues ? { verticalValues } : {}),
      syncWithTicks: merged.syncWithTicks,
      horizontal: merged.horizontal,
      vertical: merged.vertical,
      horizontalFill: merged.horizontalFill,
      verticalFill: merged.verticalFill,
      horizontalPoints: direction === "horizontal" ? g.horizontalPoints : merged.horizontalPoints,
      verticalPoints: direction === "vertical" ? g.verticalPoints : merged.verticalPoints,
      x: g.x,
      y: g.y,
      width: g.width,
      height: g.height,
      x1: coords.x1,
      y1: coords.y1,
      x2: coords.x2,
      y2: coords.y2,
      key: `line-${index}`,
      index,
      zIndex: merged.zIndex,
      offset: g.offset,
      xAxis: xAxis(),
      yAxis: yAxis(),
    };
  };

  // Computed up front: reading accessors inside a <For> child is an untracked read.
  type GridLine = {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isCustom: boolean;
    custom: JSX.Element;
  };

  const makeLine = (
    direction: "horizontal" | "vertical",
    option: GridLineType,
    index: number,
    coords: Omit<GridLine, "isCustom" | "custom">,
  ): GridLine => ({
    ...coords,
    isCustom: typeof option === "function",
    custom:
      typeof option === "function" ? option(lineItemProps(direction, index, coords)) : undefined,
  });

  const horizontalLines = createMemo((): ReadonlyArray<GridLine> => {
    const { horizontal } = merged;
    if (!horizontal) {
      return [];
    }
    const g = geom();
    return g.horizontalPoints.map((point, index) =>
      makeLine("horizontal", horizontal, index, {
        x1: g.x,
        y1: point,
        x2: g.x + g.width,
        y2: point,
      }),
    );
  });

  const verticalLines = createMemo((): ReadonlyArray<GridLine> => {
    const { vertical } = merged;
    if (!vertical) {
      return [];
    }
    const g = geom();
    return g.verticalPoints.map((point, index) =>
      makeLine("vertical", vertical, index, { x1: point, y1: g.y, x2: point, y2: g.y + g.height }),
    );
  });

  // Keyed by index, as recharts keys the lines (`line-${i}`, CartesianGrid.tsx:341, 367): the
  // lines are new objects whenever the geometry is computed again, and a line element is updated
  // in place. Whether the lines are custom is decided by the option, for the whole direction.
  const GridLines = (lineProps: {
    lines: ReadonlyArray<GridLine>;
    option: GridLineType | undefined;
  }): JSX.Element => (
    <Show
      when={typeof lineProps.option === "function"}
      fallback={
        <For each={lineProps.lines} keyed={false}>
          {(line) => (
            <line
              {...lineAttributes()}
              class={merged.class}
              x1={line().x1}
              y1={line().y1}
              x2={line().x2}
              y2={line().y2}
            />
          )}
        </For>
      }
    >
      <For each={lineProps.lines} keyed={false}>
        {(line) => <>{line().custom}</>}
      </For>
    </Show>
  );

  return (
    <Show
      when={
        isPositiveNumber(geom().width) &&
        isPositiveNumber(geom().height) &&
        isNumber(geom().x) &&
        isNumber(geom().y)
      }
    >
      {/* ZIndexLayer INSIDE the gate <Show> (a Portal must not get a reactive
          Show child — see Bar). Default grid zIndex is -100: the grid portals
          BELOW the graphical items, mirroring the reference's settled DOM. */}
      <ZIndexLayer zIndex={merged.zIndex}>
        <g
          class="recharts-cartesian-grid"
          clip-path={isZoomed() && clipPathId != null ? `url(#${clipPathId})` : undefined}
        >
          <Show
            when={
              background.hasDefinition() ||
              horizontalFills.hasDefinitions() ||
              verticalFills.hasDefinitions()
            }
          >
            <defs>
              {background.renderDefinition()}
              {horizontalFills.renderDefinitions()}
              {verticalFills.renderDefinitions()}
            </defs>
          </Show>
          <Show when={background.paint() && background.paint() !== "none"}>
            <rect
              x={geom().x}
              y={geom().y}
              ry={merged.ry}
              width={geom().width}
              height={geom().height}
              stroke="none"
              fill={background.paint()}
              fill-opacity={themeProps().fillOpacity}
              class="recharts-cartesian-grid-bg"
            />
          </Show>
          <Show when={horizontalStripes().length > 0}>
            <g class="recharts-cartesian-gridstripes-horizontal">
              <For each={horizontalStripes()}>
                {(stripe) => (
                  <rect
                    y={stripe.y}
                    x={stripe.x}
                    height={stripe.height}
                    width={stripe.width}
                    stroke="none"
                    fill={stripe.fill}
                    fill-opacity={props.fillOpacity}
                    class="recharts-cartesian-grid-bg"
                  />
                )}
              </For>
            </g>
          </Show>
          <Show when={verticalStripes().length > 0}>
            <g class="recharts-cartesian-gridstripes-vertical">
              <For each={verticalStripes()}>
                {(stripe) => (
                  <rect
                    x={stripe.x}
                    y={stripe.y}
                    width={stripe.width}
                    height={stripe.height}
                    stroke="none"
                    fill={stripe.fill}
                    fill-opacity={props.fillOpacity}
                    class="recharts-cartesian-grid-bg"
                  />
                )}
              </For>
            </g>
          </Show>
          <Show when={horizontalLines().length > 0}>
            <g class="recharts-cartesian-grid-horizontal">
              <GridLines lines={horizontalLines()} option={merged.horizontal} />
            </g>
          </Show>
          <Show when={verticalLines().length > 0}>
            <g class="recharts-cartesian-grid-vertical">
              <GridLines lines={verticalLines()} option={merged.vertical} />
            </g>
          </Show>
        </g>
      </ZIndexLayer>
    </Show>
  );
};
