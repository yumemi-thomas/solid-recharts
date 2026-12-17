// Ported from recharts 3.11.3 src/cartesian/ErrorBar.tsx.
//
// Renders whiskers (|--|) for error margins on a graphical item's data points.
// Must be a child of a graphical item (reads its data/axes via ErrorBarContext).
//
// Solid deviations / DEFERRALS (documented):
//  - React `useXAxis/useYAxis` → selectAxisWithScale.
//  - animation: each whisker <line> is wrapped in CSSTransitionAnimate (a CSS
//    `transform` scaleX/scaleY 0→1); isAnimationActive=false renders the final
//    transform immediately with no transition.
//  - arbitrary SVG-prop passthrough to the whisker group (recharts `Props = SVGProps
//    & ErrorBarProps`, e.g. a bare `begin` attribute) rides through
//    svgPropertiesNoEvents, filtered by the canonical allowlist.
import { type Accessor, createMemo, For, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Layer } from "../container/Layer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import { CSSTransitionAnimate } from "../animation/CSSTransitionAnimate";
import { EasingInput, RectangleCoordinate, DataKey } from "../util/types";
import { ReportErrorBarSettings, useErrorBarContext } from "../context/ErrorBarContext";
import { useGraphicalItemId } from "../context/RegisterGraphicalItemId";
import { useAppSelector } from "../state/hooks";
import { useIsPanorama } from "../context/PanoramaContext";
import { useChartLayout } from "../context/chartLayoutContext";
import { makeNumber, selectAxisWithScale } from "../state/selectors/axisSelectors";
import { isWellBehavedNumber } from "../util/isWellBehavedNumber";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import type { Styles1D } from "../theme/RechartsTheme";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import { svgPropertiesNoEvents, type CamelSvgProps } from "../util/svgPropertiesNoEvents";

export interface ErrorBarDataItem {
  x: number | undefined;
  y: number | undefined;
  /** The value from the data. Numeric strings count as numbers, and anything else draws no error bar. */
  value: unknown;
  /** The error from the data, not validated: one value, or a `[low, high]` pair. */
  errorVal?: unknown;
}

/**
 * Direction is decided by the chart layout (horizontal → 'y', vertical → 'x'),
 * except in Scatter where it can go both ways (hence the explicit prop).
 */
export type ErrorBarDirection = "x" | "y";

export type ErrorBarDataPointFormatter = (
  entry: unknown,
  dataKey: DataKey<unknown>,
  direction: ErrorBarDirection,
) => ErrorBarDataItem;

// Arbitrary SVG presentation props ride through to the whisker group (recharts
// `Props = SVGProps<SVGLineElement> & ErrorBarProps`). Own props below win on
// key conflicts.
type ErrorBarSvgProps = Omit<
  CamelSvgProps<JSX.LineSVGAttributes<SVGLineElement>>,
  "class" | "direction" | "width" | "offset" | "stroke" | "strokeWidth" | "children" | "ref"
> & {
  /** SVG animation-timing attribute (React's SVGProps exposes it; Solid's
   * LineSVGAttributes doesn't). Rides through to the whisker group like any
   * other passthrough attr — distinct from `animationBegin`. */
  begin?: string | number;
};

export interface ErrorBarProps extends ErrorBarSvgProps {
  /** Which data property each ErrorBar reads (single value or [low, high]). */
  dataKey: DataKey<unknown>;
  /** Width of the whisker serifs in pixels. @defaultValue 5 */
  width?: number;
  /** Direction (Scatter only; derived from layout elsewhere). */
  direction?: ErrorBarDirection;
  /** The stroke color. If "none", no line will be drawn. */
  stroke?: string;
  /** The width of the stroke. */
  strokeWidth?: number | string;
  /** Extra offset rendered as an `offset` attribute on the whisker group. @defaultValue 0 */
  offset?: number;
  /** Animation props (CSS transform scale 0→1 via CSSTransitionAnimate). */
  isAnimationActive?: boolean;
  animationBegin?: number;
  animationDuration?: number;
  animationEasing?: EasingInput;
  /** When set, relocates this element into that z-index portal (unset = inline). */
  zIndex?: number;
  class?: string;
}

const defaultLegacyErrorBarThemeProps: Styles1D = {
  stroke: "black",
  strokeWidth: 1.5,
};

const errorBarDefaultProps = {
  width: 5,
  offset: 0,
  isAnimationActive: true,
  animationBegin: 0,
  animationDuration: 400,
  animationEasing: "ease-in-out",
  zIndex: DefaultZIndexes.line,
} as const satisfies Partial<ErrorBarProps>;

function useErrorBarDirection(
  directionFromProps: Accessor<ErrorBarDirection | undefined>,
): Accessor<ErrorBarDirection> {
  const layout = useChartLayout();
  return (): ErrorBarDirection => {
    const fromProps = directionFromProps();
    if (fromProps != null) {
      return fromProps;
    }
    const l = layout();
    if (l != null) {
      return l === "horizontal" ? "y" : "x";
    }
    return "x";
  };
}

/** Per-data-point whisker lines + the CSS transform-origin for the scale animation. */
interface ErrorBarLineGroup {
  /** recharts' key of the group: `bar-${x}-${y}-${value}-${dataIndex}`. */
  key: string;
  /** Each line with recharts' key: `errorbar-${dataIndex}-${x1}-${y1}-${x2}-${y2}-${lineIndex}`. */
  lines: ReadonlyArray<RectangleCoordinate & { key: string }>;
  transformOrigin: string;
}

function ErrorBarImpl(props: {
  dataKey: DataKey<unknown>;
  width: number;
  direction: ErrorBarDirection;
  /** Allowlist-filtered, kebab-cased SVG attrs spread onto the whisker group. */
  groupSvgAttrs: Record<string, unknown>;
  isAnimationActive: boolean;
  animationBegin: number;
  animationDuration: number;
  animationEasing: EasingInput;
  zIndex: number | undefined;
  class?: string;
}): JSX.Element {
  const scaleDirection = (): string => (props.direction === "x" ? "scaleX" : "scaleY");
  const ctx = useErrorBarContext();
  const isPanorama = useIsPanorama();
  // Hooks at setup (not inside the memo); the axis id is read reactively inside
  // each selector callback (a tracking scope).
  const xAxisAcc = useAppSelector((s) =>
    selectAxisWithScale(s, "xAxis", ctx().xAxisId, isPanorama),
  );
  const yAxisAcc = useAppSelector((s) =>
    selectAxisWithScale(s, "yAxis", ctx().yAxisId, isPanorama),
  );

  // recharts spreads svgPropertiesNoEvents(others) onto the whisker GROUP (the
  // lines inherit stroke etc.; `offset` and other non-typed attrs ride along).
  const groupAttrs = (): Record<string, unknown> => props.groupSvgAttrs;

  const lineGroups = createMemo<ReadonlyArray<ErrorBarLineGroup> | null>(() => {
    const { data, dataPointFormatter, errorBarOffset: offset } = ctx();
    const xAxis = xAxisAcc();
    const yAxis = yAxisAcc();
    if (xAxis?.scale == null || yAxis?.scale == null || data == null) {
      return null;
    }
    // ErrorBar requires a number x-axis when drawing in the x direction.
    if (props.direction === "x" && xAxis.type !== "number") {
      return null;
    }

    // Only the data points that draw whiskers, found in one pass as recharts maps them (ErrorBar.tsx:157-255).
    return data.flatMap((entry, dataIndex): ErrorBarLineGroup | [] => {
      const { x, y, value, errorVal } = dataPointFormatter(entry, props.dataKey, props.direction);
      if (!errorVal || !isWellBehavedNumber(x) || !isWellBehavedNumber(y)) {
        return [];
      }
      let lowBound: number | undefined;
      let highBound: number | undefined;
      // numeric strings from the data would be concatenated by `value + highBound`
      if (Array.isArray(errorVal)) {
        lowBound = makeNumber(errorVal[0]);
        highBound = makeNumber(errorVal[1]);
      } else {
        lowBound = highBound = makeNumber(errorVal);
        if (lowBound === 0) {
          // a string '0' draws nothing, like a numeric 0
          return [];
        }
      }
      const numericValue = makeNumber(value);
      if (lowBound == null || highBound == null || numericValue == null) {
        return [];
      }

      const lines: RectangleCoordinate[] = [];
      if (props.direction === "x") {
        const { scale } = xAxis;
        const yMid = y + offset;
        const yMin = yMid + props.width;
        const yMax = yMid - props.width;
        const xMin = scale.map(numericValue - lowBound);
        const xMax = scale.map(numericValue + highBound);
        if (isWellBehavedNumber(xMin) && isWellBehavedNumber(xMax)) {
          lines.push({ x1: xMax, y1: yMin, x2: xMax, y2: yMax });
          lines.push({ x1: xMin, y1: yMid, x2: xMax, y2: yMid });
          lines.push({ x1: xMin, y1: yMin, x2: xMin, y2: yMax });
        }
      } else {
        const { scale } = yAxis;
        const xMid = x + offset;
        const xMin = xMid - props.width;
        const xMax = xMid + props.width;
        const yMin = scale.map(numericValue - lowBound);
        const yMax = scale.map(numericValue + highBound);
        if (isWellBehavedNumber(yMin) && isWellBehavedNumber(yMax)) {
          lines.push({ x1: xMin, y1: yMax, x2: xMax, y2: yMax });
          lines.push({ x1: xMid, y1: yMin, x2: xMid, y2: yMax });
          lines.push({ x1: xMin, y1: yMin, x2: xMax, y2: yMin });
        }
      }
      if (lines.length === 0) {
        return [];
      }
      const transformOrigin = `${x + offset}px ${y + offset}px`;
      return {
        key: `bar-${x}-${y}-${String(value)}-${dataIndex}`,
        lines: lines.map((c, lineIndex) => ({
          ...c,
          key: `errorbar-${dataIndex}-${c.x1}-${c.y1}-${c.x2}-${c.y2}-${lineIndex}`,
        })),
        transformOrigin,
      };
    });
  });

  return (
    // As in recharts, the z-index layer stays mounted while the bars come and go.
    <ZIndexLayer zIndex={props.zIndex}>
      <Show when={lineGroups()}>
        {(groups) => (
          <Layer class="recharts-errorBars" clipPath={ctx().clipPath}>
            {/* Keyed as recharts keys the groups and their lines. */}
            <For each={groups()} keyed={(group) => group.key}>
              {(group) => (
                // Raw <g> (mirrors Layer's `recharts-layer` class) so the Record spread can carry the
                // non-typed `offset` attribute.
                <g class={["recharts-layer", "recharts-errorBar"]} {...groupAttrs()}>
                  <For each={group().lines} keyed={(line) => line.key}>
                    {(c) => {
                      const lineStyle = (): JSX.CSSProperties | undefined =>
                        props.isAnimationActive
                          ? { "transform-origin": group().transformOrigin }
                          : undefined;
                      return (
                        <CSSTransitionAnimate
                          animationId={`error-bar-${props.direction}_${c().x1}-${c().x2}-${c().y1}-${c().y2}`}
                          from={`${scaleDirection()}(0)`}
                          to={`${scaleDirection()}(1)`}
                          attributeName="transform"
                          begin={props.animationBegin}
                          easing={
                            typeof props.animationEasing === "string"
                              ? props.animationEasing
                              : undefined
                          }
                          isActive={props.isAnimationActive}
                          duration={props.animationDuration}
                          renderStable={(style) => (
                            <line
                              x1={c().x1}
                              y1={c().y1}
                              x2={c().x2}
                              y2={c().y2}
                              style={{
                                ...lineStyle(),
                                transform: style().transform,
                                transition: style().transition,
                              }}
                            />
                          )}
                        />
                      );
                    }}
                  </For>
                </g>
              )}
            </For>
          </Layer>
        )}
      </Show>
    </ZIndexLayer>
  );
}

/**
 * Renders whiskers representing error margins. Symmetric (single value) or
 * asymmetric ([low, high]) relative to the data value.
 *
 * @consumes ErrorBarContext
 */
export function ErrorBar(props: ErrorBarProps): JSX.Element {
  // Bar and Scatter evaluate their children one extra time, outside of the item, to collect the Cells.
  // That copy has no data, and its zIndex portal would leave an empty layer behind.
  const isInGraphicalItem = useGraphicalItemId() != null;
  const themeProps = useBackwardsCompatibleTheme<Styles1D>(
    (theme) => theme.errorBar,
    () => props,
    defaultLegacyErrorBarThemeProps,
  );
  const merged = resolveDefaultProps(
    merge(props, {
      get stroke() {
        return themeProps().stroke;
      },
      get strokeWidth() {
        return themeProps().strokeWidth;
      },
      get strokeOpacity() {
        return themeProps().strokeOpacity;
      },
      get strokeDasharray() {
        return themeProps().strokeDasharray;
      },
    }),
    errorBarDefaultProps,
  );
  const direction = useErrorBarDirection(() => props.direction);
  // Everything that isn't ErrorBar config is an SVG presentation prop for the
  // whisker group (recharts: `const { direction, width, dataKey, ...others } =
  // props; svgPropertiesNoEvents(others)`). The allowlist filter drops any
  // remaining non-SVG keys (and the merge proxy's symbols).
  const svgRest = omit(
    merged,
    "dataKey",
    "width",
    "direction",
    "isAnimationActive",
    "animationBegin",
    "animationDuration",
    "animationEasing",
    "zIndex",
    "class",
  );
  const groupSvgAttrs = createMemo<Record<string, unknown>>(() =>
    svgPropertiesNoEvents({ ...svgRest }),
  );
  return (
    <Show when={isInGraphicalItem}>
      <ReportErrorBarSettings dataKey={merged.dataKey} direction={direction()} />
      <ErrorBarImpl
        dataKey={merged.dataKey}
        width={merged.width}
        direction={direction()}
        groupSvgAttrs={groupSvgAttrs()}
        isAnimationActive={merged.isAnimationActive}
        animationBegin={merged.animationBegin}
        animationDuration={merged.animationDuration}
        animationEasing={merged.animationEasing}
        zIndex={merged.zIndex}
        class={merged.class}
      />
    </Show>
  );
}

ErrorBar.displayName = "ErrorBar";
