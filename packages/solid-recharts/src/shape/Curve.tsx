/**
 * @fileOverview Curve
 *
 * Ported from recharts 3.8.1 src/shape/Curve.tsx (commit 7a23854).
 * Solid deviations:
 *   - `className` → `class` (Omit the wide SVG `class`); `clsx` → `class={[...]}`.
 *   - `resolveDefaultProps` → `merge()` defaults via per-prop `?? default`.
 *   - `React.forwardRef` → `ref?: SVGPathElement | ((el: SVGPathElement) => void)`.
 *   - `return null` → `<Show>`.
 *   - `useChartLayout()` returns `Accessor<LayoutType | undefined>` in Solid.
 *   - `svgPropertiesNoEvents(props)` (attributes) + `adaptEventHandlers(props)`
 *     (events, rewrapped props-first) — same split as recharts Curve.
 *   - Pair area coordinates by index to avoid copying every point.
 *   - One `@ts-expect-error` from recharts kept: d3's `defined()` changes the
 *     generic type internally but its typings don't reflect that.
 */
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { Show, omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsFill } from "../fill/RechartsFill";
import { useShapeFill } from "../fill/fillDefinitions";
import type { Area as D3AreaCurve, CurveFactory, Line as D3LineCurve } from "d3-shape";
import {
  area as shapeArea,
  curveBasis,
  curveBasisClosed,
  curveBasisOpen,
  curveBumpX,
  curveBumpY,
  curveLinear,
  curveLinearClosed,
  curveMonotoneX,
  curveMonotoneY,
  curveNatural,
  curveStep,
  curveStepAfter,
  curveStepBefore,
  line as shapeLine,
} from "../vendor/d3-shape";
import { isNumber, upperFirst } from "../util/DataUtils";
import { isWellBehavedNumber } from "../util/isWellBehavedNumber";
import { svgPropertiesNoEvents } from "../util/svgPropertiesNoEvents";
import { adaptEventHandlers } from "../util/adaptEventHandlers";
import { useChartLayout } from "../context/chartLayoutContext";
import type {
  AttributesWithProps,
  Coordinate,
  LayoutType,
  NullableCoordinate,
} from "../util/types";

// ---------------------------------------------------------------------------
// Curve factory lookup
// ---------------------------------------------------------------------------

interface CurveFactories {
  [index: string]: CurveFactory;
}

const CURVE_FACTORIES: CurveFactories = {
  curveBasisClosed,
  curveBasisOpen,
  curveBasis,
  curveBumpX,
  curveBumpY,
  curveLinearClosed,
  curveLinear,
  curveMonotoneX,
  curveMonotoneY,
  curveNatural,
  curveStep,
  curveStepAfter,
  curveStepBefore,
};

/**
 * @inline
 */
export type CurveType =
  | "basis"
  | "basisClosed"
  | "basisOpen"
  | "bumpX"
  | "bumpY"
  | "bump"
  | "linear"
  | "linearClosed"
  | "natural"
  | "monotoneX"
  | "monotoneY"
  | "monotone"
  | "step"
  | "stepBefore"
  | "stepAfter"
  | CurveFactory;

/**
 * @inline
 */
export type BaseLineType = number | ReadonlyArray<NullableCoordinate>;

const defined = (p: NullableCoordinate): p is Coordinate =>
  isWellBehavedNumber(p.x) && isWellBehavedNumber(p.y);

const getX = (p: Coordinate): number => p.x;
const getY = (p: Coordinate): number => p.y;

const getCurveFactory = (type: CurveType, layout: LayoutType | undefined): CurveFactory => {
  if (typeof type === "function") {
    return type;
  }

  const name = `curve${upperFirst(type)}`;

  if ((name === "curveMonotone" || name === "curveBump") && layout) {
    const factory = CURVE_FACTORIES[`${name}${layout === "vertical" ? "Y" : "X"}`];
    if (factory) {
      return factory;
    }
  }
  return CURVE_FACTORIES[name] ?? curveLinear;
};

// ---------------------------------------------------------------------------
// getPath — exported pure helper
// ---------------------------------------------------------------------------

type GetPathProps = Pick<CurveOwnProps, "type" | "points" | "baseLine" | "layout" | "connectNulls">;

export const defaultCurveProps = {
  connectNulls: false,
  type: "linear",
} as const satisfies Partial<CurveOwnProps>;

/**
 * Calculate the path of curve. Returns null if points is an empty array.
 * @return path or null
 */
export const getPath = ({
  type = defaultCurveProps.type,
  points = [],
  baseLine,
  layout,
  connectNulls = defaultCurveProps.connectNulls,
}: GetPathProps): string | null => {
  const curveFactory = getCurveFactory(type, layout);

  // Preserve the original point/baseline pairing even when connecting gaps.
  // D3 invokes coordinate accessors only for defined pairs. Passing indices
  // avoids copying the payload and other fields of every point on each frame.
  if (typeof baseLine === "object" && baseLine != null) {
    const valid = (i: number): boolean => {
      const point = points[i];
      const base = baseLine[i];
      return point != null && base != null && defined(base) && defined(point);
    };
    const indices: number[] = [];
    for (let i = 0; i < points.length; i++) {
      if (connectNulls === false || valid(i)) indices.push(i);
    }
    const area = shapeArea<number>().curve(curveFactory);
    if (connectNulls === false) area.defined(valid);
    const x = (i: number): number => points[i]?.x ?? 0;
    const y = (i: number): number => points[i]?.y ?? 0;
    if (layout === "vertical") {
      area
        .y(y)
        .x1(x)
        .x0((i) => baseLine[i]?.x ?? 0);
    } else {
      area
        .x(x)
        .y1(y)
        .y0((i) => baseLine[i]?.y ?? 0);
    }
    return area(indices);
  }

  const formatPoints: ReadonlyArray<NullableCoordinate> = connectNulls
    ? points.filter(defined)
    : points;
  let lineFunction: D3LineCurve<Coordinate> | D3AreaCurve<Coordinate>;
  if (layout === "vertical" && isNumber(baseLine)) {
    lineFunction = shapeArea<Coordinate>().y(getY).x1(getX).x0(baseLine);
  } else if (isNumber(baseLine)) {
    lineFunction = shapeArea<Coordinate>().x(getX).y1(getY).y0(baseLine);
  } else {
    lineFunction = shapeLine<Coordinate>().x(getX).y(getY);
  }

  // @ts-expect-error the defined call changes the generic type internally but d3 types don't reflect that
  const nullableLineFunction: D3LineCurve<NullableCoordinate> = lineFunction
    .defined(defined)
    .curve(curveFactory);

  return nullableLineFunction(formatPoints);
};

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface CurveOwnProps {
  /**
   * The fill of the curve. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * Set the `color` of the fill object: there is no theme color to fall back to.
   *
   * @since 3.11
   * @example <Curve fill={{ color: "blue", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  class?: string;
  /**
   * The interpolation type of curve. Allows custom interpolation function.
   *
   * @defaultValue linear
   * @link https://d3js.org/d3-shape/curve
   */
  type?: CurveType;
  /**
   * This option affects the interpolation algorithm when the `type` prop is set to 'monotone'.
   * It also specifies the type of baseline when the curve is closed.
   */
  layout?: LayoutType;
  /**
   * Baseline of the area:
   * - number: uses the corresponding axis value as a flat baseline;
   * - an array of coordinates: describes a custom baseline path.
   */
  baseLine?: BaseLineType;
  /**
   * The coordinates of all the points in the curve, like an array of objects with x and y coordinates.
   */
  points?: ReadonlyArray<NullableCoordinate>;
  /**
   * Whether to connect the curve across null points.
   *
   * @defaultValue false
   */
  connectNulls?: boolean;
  path?: string;
  /** The size of the plot area, when the curve is drawn by a Line or an Area. */
  width?: number;
  height?: number;
  /**
   * Ref callback or element ref for the underlying <path> element.
   * (Replaces React's `pathRef: Ref<SVGPathElement>`.)
   */
  pathRef?: SVGPathElement | ((el: SVGPathElement) => void);
  /**
   * The pattern of dashes and gaps used to paint the line.
   *
   * @example strokeDasharray="5 5"
   * @example strokeDasharray={10}
   */
  strokeDasharray?: string | number;
}

type CurveSvgProps = Omit<CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>, "class" | "fill">;

/** Event handlers are called with the props of the curve, then the event. */
export type CurveProps = AttributesWithProps<
  CurveSvgProps,
  Omit<CurveSvgProps, `on${string}`> & CurveOwnProps
> &
  CurveOwnProps;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const Curve = (props: CurveProps): JSX.Element => {
  const layoutFromContext = useChartLayout();

  const hasPoints = (): boolean => props.points != null && props.points.length > 0;
  const hasPath = (): boolean => props.path != null && props.path.length > 0;

  const realPath = (): string | null | undefined => {
    if (hasPoints()) {
      return getPath({
        type: props.type,
        points: props.points,
        baseLine: props.baseLine,
        layout: props.layout ?? layoutFromContext(),
        connectNulls: props.connectNulls,
      });
    }
    return props.path;
  };

  // Convert null → undefined so the `d` attr is simply omitted (null is not a
  // valid SVG attribute value here, but d3 can return null for empty point sets).
  const dAttr = (): string | undefined => {
    const p = realPath();
    return p === null ? undefined : p;
  };

  // `strokeDasharray` (camelCase) is forwarded by the spread — svgPropertiesNoEvents
  // renames it to the kebab `stroke-dasharray` DOM attribute (see svg-attribute-rename).
  const rest = omit(
    props,
    "class",
    "type",
    "layout",
    "baseLine",
    "points",
    "connectNulls",
    "path",
    "pathRef",
  );
  const fill = useShapeFill(() => props.fill);
  const others = (): Record<string, unknown> => ({ ...rest, fill: fill.paint() });
  // Handlers get the `fill` that the curve paints with, never a fill object.
  const handlerProps = (): object =>
    typeof props.fill === "object" ? { ...props, fill: fill.paint() } : props;

  // recharts Curve spreads `svgPropertiesNoEvents(props)` for attributes and
  // `adaptEventHandlers(props)` for events — the latter rewraps each handler to be
  // called with `(props, event)` (props-first). We mirror that split: attributes
  // from `others()` (the manual omit), events from the FULL props so handlers
  // receive the complete curve props as recharts does (Line.spec relies on this).
  return (
    <>
      {fill.renderDefinition()}
      <Show when={hasPoints() || hasPath()}>
        <path
          {...svgPropertiesNoEvents(others())}
          {...(adaptEventHandlers(handlerProps()) ?? {})}
          class={["recharts-curve", props.class]}
          d={dAttr()}
          ref={props.pathRef}
        />
      </Show>
    </>
  );
};
