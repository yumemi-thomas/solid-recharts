// Ported from recharts 3.11.3 src/polar/PolarGrid.tsx.
import { shallowEqual } from "../util/ShallowEqual";
import { createMemo, For, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector } from "../state/hooks";
import { AxisId } from "../state/cartesianAxisSlice";
import { selectPolarGridAngles, selectPolarGridRadii } from "../state/selectors/polarGridSelectors";
import { selectPolarViewBox } from "../state/selectors/polarAxisSelectors";
import { polarToCartesian } from "../util/PolarUtils";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import type { Percent } from "../util/types";
import { getPercentValue } from "../util/DataUtils";
import { pickSvgProps } from "../util/pickSvgProps";
import { type CamelSvgProps, svgPropertiesNoEvents } from "../util/svgPropertiesNoEvents";
import type { RechartsFill } from "../fill/RechartsFill";
import { splitFill, useFillPaint } from "../fill/fillDefinitions";
import { type ColorStyles2D, useThemeFillObject, withFillColor } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";

// The other SVG presentation props go to every ring and every radial line.
type GridSvgAttributes = Omit<
  CamelSvgProps<JSX.LineSVGAttributes<SVGLineElement>>,
  `on${string}` | "children" | "class" | "id" | "ref" | "style" | keyof ColorStyles2D
>;

export interface PolarGridProps extends GridSvgAttributes, Omit<ColorStyles2D, "fill"> {
  cx?: number;
  cy?: number;
  innerRadius?: number;
  outerRadius?: number;
  polarAngles?: ReadonlyArray<number>;
  /**
   * The radii of the concentric grid lines: pixels, or percentages of the outer radius.
   * Without it, the grid follows the ticks of the radius axis.
   */
  polarRadius?: ReadonlyArray<number | Percent>;
  gridType?: "polygon" | "circle";
  radialLines?: boolean;
  angleAxisId?: AxisId;
  radiusAxisId?: AxisId;
  /**
   * Extra CSS class(es) for the grid elements (recharts: `className`). Like
   * recharts, it lands on every concentric ring (joined with the
   * `recharts-polar-grid-concentric-*` class) and on every radial line, so
   * selectors like `first:fill-muted` can target individual rings.
   */
  class?: string;
  style?: JSX.CSSProperties;
  /**
   * The background of the grid: a color, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Drawn behind the grid lines.
   *
   * @defaultValue none
   * @since 3.11 accepts a fill object
   */
  fill?: string | RechartsFill;
  /** Stacking order within the chart's z-index system. @defaultValue DefaultZIndexes.grid */
  zIndex?: number;
}

export const polarGridDefaultProps = {
  angleAxisId: 0,
  radiusAxisId: 0,
  gridType: "polygon",
  radialLines: true,
  zIndex: DefaultZIndexes.grid,
} as const satisfies Partial<PolarGridProps>;

// The colors without a theme.
const defaultLegacyThemeProps: ColorStyles2D = {
  stroke: "#ccc",
  strokeWidth: 1,
  fill: "none",
};

const getPolygonPath = (
  radius: number,
  cx: number,
  cy: number,
  polarAngles: ReadonlyArray<number>,
): string => {
  let path = "";
  polarAngles.forEach((angle, i) => {
    const point = polarToCartesian(cx, cy, radius, angle);
    path += i ? `L ${point.x},${point.y}` : `M ${point.x},${point.y}`;
  });
  path += "Z";
  return path;
};

interface GridElementProps {
  cx: number;
  cy: number;
  /** SVG attributes that every ring and every line gets. */
  svgProps: Record<string, unknown>;
  class: string | undefined;
}

const ConcentricRing = (
  props: GridElementProps & {
    radius: number;
    gridType: "polygon" | "circle";
    polarAngles: ReadonlyArray<number>;
    fill: string | undefined;
  },
): JSX.Element => (
  <Show
    when={props.gridType === "circle"}
    fallback={
      <path
        {...props.svgProps}
        fill={props.fill}
        class={["recharts-polar-grid-concentric-polygon", props.class]}
        d={getPolygonPath(props.radius, props.cx, props.cy, props.polarAngles)}
      />
    }
  >
    <circle
      {...props.svgProps}
      fill={props.fill}
      class={["recharts-polar-grid-concentric-circle", props.class]}
      cx={props.cx}
      cy={props.cy}
      r={props.radius}
    />
  </Show>
);

const RadialLine = (
  props: GridElementProps & { angle: number; innerRadius: number; outerRadius: number },
): JSX.Element => {
  const start = (): { x: number; y: number } =>
    polarToCartesian(props.cx, props.cy, props.innerRadius, props.angle);
  const end = (): { x: number; y: number } =>
    polarToCartesian(props.cx, props.cy, props.outerRadius, props.angle);
  return (
    <line
      {...props.svgProps}
      class={props.class}
      x1={start().x}
      y1={start().y}
      x2={end().x}
      y2={end().y}
    />
  );
};

type GridGeometry = {
  cx: number;
  cy: number;
  innerRadius: number;
  outerRadius: number;
  angles: ReadonlyArray<number>;
  radii: ReadonlyArray<number>;
};

/**
 * @consumes PolarViewBoxContext
 */
export const PolarGrid = (props: PolarGridProps): JSX.Element => {
  // `merge` would let an explicit `undefined` win over a default.
  const resolved = {
    get gridType() {
      return props.gridType ?? polarGridDefaultProps.gridType;
    },
    get radialLines() {
      return props.radialLines ?? polarGridDefaultProps.radialLines;
    },
    get angleAxisId() {
      return props.angleAxisId ?? polarGridDefaultProps.angleAxisId;
    },
    get radiusAxisId() {
      return props.radiusAxisId ?? polarGridDefaultProps.radiusAxisId;
    },
    get zIndex() {
      return props.zIndex ?? polarGridDefaultProps.zIndex;
    },
  };
  // From here on, `fill` is the base color.
  const explicitProps = merge(omit(props, "fill"), {
    get fill(): string | undefined {
      return splitFill(props.fill).color;
    },
  });
  const themeProps = useBackwardsCompatibleTheme<ColorStyles2D>(
    (theme) => withFillColor(theme.grid),
    () => explicitProps,
    defaultLegacyThemeProps,
  );
  // Without a fill of its own, the grid paints with the fill object of the theme, if there is one.
  const themeFillObject = useThemeFillObject((theme) => theme.grid);
  const background = useFillPaint(
    () => props.fill ?? themeFillObject(),
    () => themeProps().fill,
    "recharts-polar-grid-fill",
  );

  const polarViewBox = useAppSelector(selectPolarViewBox);
  const anglesFromStore = useAppSelector((state) =>
    selectPolarGridAngles(state, resolved.angleAxisId),
  );
  const radiiFromStore = useAppSelector((state) =>
    selectPolarGridRadii(state, resolved.radiusAxisId),
  );

  const geometry = createMemo<GridGeometry | undefined>(() => {
    const viewBox = polarViewBox();
    const angles = props.polarAngles ?? anglesFromStore();
    const radii = props.polarRadius ?? radiiFromStore();
    const outerRadius = viewBox?.outerRadius ?? props.outerRadius ?? 0;
    if (angles == null || radii == null || outerRadius <= 0) {
      return undefined;
    }
    return {
      cx: viewBox?.cx ?? props.cx ?? 0,
      cy: viewBox?.cy ?? props.cy ?? 0,
      innerRadius: viewBox?.innerRadius ?? props.innerRadius ?? 0,
      outerRadius,
      angles,
      radii: radii.map((radius) => getPercentValue(radius, outerRadius)),
    };
  });
  const svgProps = createMemo<Record<string, unknown>>(
    () => ({
      ...svgPropertiesNoEvents(pickSvgProps(themeProps())),
      cx: geometry()?.cx,
      cy: geometry()?.cy,
      fill: background.paint(),
    }),
    { equals: shallowEqual },
  );
  const hasBackground = (): boolean => {
    const fill = background.paint();
    return fill != null && fill !== "" && fill !== "none";
  };

  return (
    <Show when={geometry()}>
      {(grid) => (
        <ZIndexLayer zIndex={resolved.zIndex}>
          <g class="recharts-polar-grid">
            <Show when={background.hasDefinition()}>
              <defs>{background.renderDefinition()}</defs>
            </Show>
            <Show when={grid().radii.length > 0}>
              <g class="recharts-polar-grid-concentric">
                {/* The background comes first, so it does not cover the strokes of the smaller rings */}
                <Show when={hasBackground()}>
                  <ConcentricRing
                    cx={grid().cx}
                    cy={grid().cy}
                    radius={Math.max(...grid().radii)}
                    gridType={resolved.gridType}
                    polarAngles={grid().angles}
                    svgProps={svgProps()}
                    fill={background.paint()}
                    class={props.class}
                  />
                </Show>
                <For each={grid().radii} keyed={false}>
                  {(radius) => (
                    <ConcentricRing
                      cx={grid().cx}
                      cy={grid().cy}
                      radius={radius()}
                      gridType={resolved.gridType}
                      polarAngles={grid().angles}
                      svgProps={svgProps()}
                      fill="none"
                      class={props.class}
                    />
                  )}
                </For>
              </g>
            </Show>
            <Show when={resolved.radialLines && grid().angles.length > 0}>
              <g class="recharts-polar-grid-angle">
                <For each={grid().angles} keyed={false}>
                  {(angle) => (
                    <RadialLine
                      cx={grid().cx}
                      cy={grid().cy}
                      angle={angle()}
                      innerRadius={grid().innerRadius}
                      outerRadius={grid().outerRadius}
                      svgProps={svgProps()}
                      class={props.class}
                    />
                  )}
                </For>
              </g>
            </Show>
          </g>
        </ZIndexLayer>
      )}
    </Show>
  );
};
