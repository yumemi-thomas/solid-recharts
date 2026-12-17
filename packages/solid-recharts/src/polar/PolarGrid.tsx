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

// One element of the grid: its SVG attributes and its classes.
type GridShape = { attributes: Record<string, unknown>; class: JSX.ClassValue };
// A radial line, keyed by its angle as recharts keys it (`line-${entry}`, PolarGrid.tsx:179).
type GridLine = GridShape & { angle: number };

type GridGeometry = {
  cx: number;
  cy: number;
  innerRadius: number;
  outerRadius: number;
  angles: ReadonlyArray<number>;
  radii: ReadonlyArray<number>;
};

// The angles and radii are new arrays whenever the store recomputes them; equal ones draw the same grid.
const sameGeometry = (a: GridGeometry | undefined, b: GridGeometry | undefined): boolean =>
  a === b ||
  (a != null &&
    b != null &&
    a.cx === b.cx &&
    a.cy === b.cy &&
    a.innerRadius === b.innerRadius &&
    a.outerRadius === b.outerRadius &&
    shallowEqual(a.angles, b.angles) &&
    shallowEqual(a.radii, b.radii));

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
  // The selectors map the ticks to a new array whenever the ticks are computed again; an equal one draws the
  // same grid.
  const anglesFromStore = useAppSelector(
    (state) => selectPolarGridAngles(state, resolved.angleAxisId),
    shallowEqual,
  );
  const radiiFromStore = useAppSelector(
    (state) => selectPolarGridRadii(state, resolved.radiusAxisId),
    shallowEqual,
  );

  const geometry = createMemo<GridGeometry | undefined>(
    () => {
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
    },
    { equals: sameGeometry },
  );
  // What recharts' `svgPropertiesNoEvents(props)` gives every ring and every line: the presentation
  // props, then `cx`, `cy` and the background paint (PolarGrid.tsx:320-336).
  const svgProps = createMemo<Record<string, unknown>>(
    () => ({
      ...svgPropertiesNoEvents(pickSvgProps(themeProps())),
      cx: geometry()?.cx,
      cy: geometry()?.cy,
      fill: background.paint(),
    }),
    { equals: shallowEqual },
  );
  const isCircle = (): boolean => resolved.gridType === "circle";
  // A concentric circle or polygon, as `ConcentricCircle` / `ConcentricPolygon` draw it
  // (PolarGrid.tsx:190-218): the shape props, with `radius` among them, then the geometry.
  const ring = (grid: GridGeometry, radius: number, fill: string | undefined): GridShape => {
    const attributes = { ...svgProps(), radius, fill };
    return isCircle()
      ? {
          attributes: { ...attributes, cx: grid.cx, cy: grid.cy, r: radius },
          class: ["recharts-polar-grid-concentric-circle", props.class],
        }
      : {
          attributes: { ...attributes, d: getPolygonPath(radius, grid.cx, grid.cy, grid.angles) },
          class: ["recharts-polar-grid-concentric-polygon", props.class],
        };
  };
  // The background comes first, so it does not cover the strokes of the smaller rings
  // (PolarGrid.tsx:234-236).
  const backgroundRing = createMemo<GridShape | undefined>(() => {
    const grid = geometry();
    const fill = background.paint();
    if (grid == null || grid.radii.length === 0 || fill == null || fill === "" || fill === "none") {
      return undefined;
    }
    return ring(grid, Math.max(...grid.radii), fill);
  });
  // Every ring and every line is computed here, once for the grid, as recharts maps them in one
  // render (PolarGrid.tsx:165-184, 238-246); each row of the lists below reads only its own entry.
  const rings = createMemo<ReadonlyArray<GridShape>>(() => {
    const grid = geometry();
    return grid == null ? [] : grid.radii.map((radius) => ring(grid, radius, "none"));
  });
  const lines = createMemo<ReadonlyArray<GridLine>>(() => {
    const grid = geometry();
    if (grid == null || !resolved.radialLines) {
      return [];
    }
    const attributes = svgProps();
    return grid.angles.map((angle) => {
      const start = polarToCartesian(grid.cx, grid.cy, grid.innerRadius, angle);
      const end = polarToCartesian(grid.cx, grid.cy, grid.outerRadius, angle);
      return {
        angle,
        attributes: { ...attributes, x1: start.x, y1: start.y, x2: end.x, y2: end.y },
        class: props.class,
      };
    });
  });

  return (
    <Show when={geometry()}>
      <ZIndexLayer zIndex={resolved.zIndex}>
        <g class="recharts-polar-grid">
          <Show when={background.hasDefinition()}>
            <defs>{background.renderDefinition()}</defs>
          </Show>
          <Show when={rings().length > 0}>
            <g class="recharts-polar-grid-concentric">
              <Show
                when={isCircle()}
                fallback={
                  <>
                    <Show when={backgroundRing()}>
                      {(shape) => <path {...shape().attributes} class={shape().class} />}
                    </Show>
                    <For each={rings()} keyed={false}>
                      {(shape) => <path {...shape().attributes} class={shape().class} />}
                    </For>
                  </>
                }
              >
                <Show when={backgroundRing()}>
                  {(shape) => <circle {...shape().attributes} class={shape().class} />}
                </Show>
                <For each={rings()} keyed={false}>
                  {(shape) => <circle {...shape().attributes} class={shape().class} />}
                </For>
              </Show>
            </g>
          </Show>
          <Show when={lines().length > 0}>
            <g class="recharts-polar-grid-angle">
              <For each={lines()} keyed={(line) => line.angle}>
                {(line) => <line {...line().attributes} class={line().class} />}
              </For>
            </g>
          </Show>
        </g>
      </ZIndexLayer>
    </Show>
  );
};
