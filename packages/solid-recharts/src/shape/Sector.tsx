/**
 * @fileOverview Sector
 *
 * Ported from recharts 3.8.1 src/shape/Sector.tsx (commit 7a23854).
 * Pure geometry helpers copied verbatim. Solid deviations: `resolveDefaultProps`
 * → per-prop `?? default` accessors; `className` → `class` (Omit the wide SVG
 * `class`); `clsx` → `class={[...]}`; `return null` → `<Show>`.
 */
import { shallowEqual } from "../util/ShallowEqual";
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createMemo, Show, omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsFill } from "../fill/RechartsFill";
import { useShapeFill } from "../fill/fillDefinitions";
import { GeometrySector, GeometrySectorWithCornerRadius } from "../util/types";
import { polarToCartesian, RADIAN } from "../util/PolarUtils";
import { getPercentValue, mathSign } from "../util/DataUtils";
import {
  svgPropertiesAndEvents,
  svgPropertiesAndEventsOfProps,
} from "../util/svgPropertiesAndEvents";
import { roundTemplateLiteral } from "../util/round";

const getDeltaAngle = (startAngle: number, endAngle: number): number => {
  const sign = mathSign(endAngle - startAngle);
  const deltaAngle = Math.min(Math.abs(endAngle - startAngle), 359.999);

  return sign * deltaAngle;
};

interface TangentCircleDef {
  cx: number;
  cy: number;
  radius: number;
  angle: number;
  sign: number;
  isExternal?: boolean;
  cornerRadius: number;
  cornerIsExternal?: boolean;
}

const getTangentCircle = ({
  cx,
  cy,
  radius,
  angle,
  sign,
  isExternal,
  cornerRadius,
  cornerIsExternal,
}: TangentCircleDef) => {
  const centerRadius = cornerRadius * (isExternal ? 1 : -1) + radius;
  const theta = Math.asin(cornerRadius / centerRadius) / RADIAN;
  const centerAngle = cornerIsExternal ? angle : angle + sign * theta;
  const center = polarToCartesian(cx, cy, centerRadius, centerAngle);
  // The coordinate of point which is tangent to the circle
  const circleTangency = polarToCartesian(cx, cy, radius, centerAngle);
  // The coordinate of point which is tangent to the radius line
  const lineTangencyAngle = cornerIsExternal ? angle - sign * theta : angle;
  const lineTangency = polarToCartesian(
    cx,
    cy,
    centerRadius * Math.cos(theta * RADIAN),
    lineTangencyAngle,
  );
  return { center, circleTangency, lineTangency, theta };
};

const getSectorPath = ({
  cx,
  cy,
  innerRadius,
  outerRadius,
  startAngle,
  endAngle,
}: GeometrySector): string => {
  const angle = getDeltaAngle(startAngle, endAngle);

  // When the angle of sector equals to 360, star point and end point coincide
  const tempEndAngle = startAngle + angle;
  const outerStartPoint = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEndPoint = polarToCartesian(cx, cy, outerRadius, tempEndAngle);

  let path = roundTemplateLiteral`M ${outerStartPoint.x},${outerStartPoint.y}
    A ${outerRadius},${outerRadius},0,
    ${+(Math.abs(angle) > 180)},${+(startAngle > tempEndAngle)},
    ${outerEndPoint.x},${outerEndPoint.y}
  `;

  if (innerRadius > 0) {
    const innerStartPoint = polarToCartesian(cx, cy, innerRadius, startAngle);
    const innerEndPoint = polarToCartesian(cx, cy, innerRadius, tempEndAngle);
    path += roundTemplateLiteral`L ${innerEndPoint.x},${innerEndPoint.y}
            A ${innerRadius},${innerRadius},0,
            ${+(Math.abs(angle) > 180)},${+(startAngle <= tempEndAngle)},
            ${innerStartPoint.x},${innerStartPoint.y} Z`;
  } else {
    path += roundTemplateLiteral`L ${cx},${cy} Z`;
  }

  return path;
};

/**
 * Returns the SVG path of a sector with rounded corners.
 * If the sector is too narrow for the full cornerRadius, the corners shrink to fit, unless forceCornerRadius is set.
 */
const getSectorWithCorner = ({
  cx,
  cy,
  innerRadius,
  outerRadius,
  cornerRadius,
  forceCornerRadius,
  cornerIsExternal,
  startAngle,
  endAngle,
}: GeometrySectorWithCornerRadius): string => {
  const sign = mathSign(endAngle - startAngle);
  const deltaAngle = Math.abs(startAngle - endAngle);
  /*
   * In a narrow sector, the two corners of the same arc would overlap.
   * Instead of dropping the rounded corners, shrink them to the largest radius that still fits, like d3-shape does.
   * With α being half of the sector angle, a circle that touches both radial edges and the outer arc
   * has radius outerRadius * sin(α) / (1 + sin(α)),
   * and a circle that touches both radial edges and the inner arc has radius innerRadius * sin(α) / (1 - sin(α)).
   */
  const shouldFitCorners = !forceCornerRadius && !cornerIsExternal && deltaAngle < 180;
  const sinHalfAngle = Math.sin((deltaAngle / 2) * RADIAN);
  const outerCornerRadius = shouldFitCorners
    ? Math.min(cornerRadius, (outerRadius * sinHalfAngle) / (1 + sinHalfAngle))
    : cornerRadius;
  const innerCornerRadius = shouldFitCorners
    ? Math.min(cornerRadius, (innerRadius * sinHalfAngle) / (1 - sinHalfAngle))
    : cornerRadius;
  const {
    circleTangency: soct,
    lineTangency: solt,
    theta: sot,
  } = getTangentCircle({
    cx,
    cy,
    radius: outerRadius,
    angle: startAngle,
    sign,
    cornerRadius: outerCornerRadius,
    cornerIsExternal,
  });
  const {
    circleTangency: eoct,
    lineTangency: eolt,
    theta: eot,
  } = getTangentCircle({
    cx,
    cy,
    radius: outerRadius,
    angle: endAngle,
    sign: -sign,
    cornerRadius: outerCornerRadius,
    cornerIsExternal,
  });
  const outerArcAngle = cornerIsExternal
    ? Math.abs(startAngle - endAngle)
    : Math.abs(startAngle - endAngle) - sot - eot;

  /*
   * The corners only overlap here when forceCornerRadius is set, otherwise they have been shrunk to fit.
   * Floating point rounding can make outerArcAngle slightly negative when the corners fit exactly,
   * so a negative outerArcAngle alone must not drop the rounded corners.
   */
  if (outerArcAngle < 0 && forceCornerRadius) {
    return roundTemplateLiteral`M ${solt.x},${solt.y}
      a${cornerRadius},${cornerRadius},0,0,1,${cornerRadius * 2},0
      a${cornerRadius},${cornerRadius},0,0,1,${-cornerRadius * 2},0
    `;
  }

  let path = roundTemplateLiteral`M ${solt.x},${solt.y}
    A${outerCornerRadius},${outerCornerRadius},0,0,${+(sign < 0)},${soct.x},${soct.y}
    A${outerRadius},${outerRadius},0,${+(outerArcAngle > 180)},${+(sign < 0)},${eoct.x},${eoct.y}
    A${outerCornerRadius},${outerCornerRadius},0,0,${+(sign < 0)},${eolt.x},${eolt.y}
  `;

  if (innerRadius > 0) {
    const {
      circleTangency: sict,
      lineTangency: silt,
      theta: sit,
    } = getTangentCircle({
      cx,
      cy,
      radius: innerRadius,
      angle: startAngle,
      sign,
      isExternal: true,
      cornerRadius: innerCornerRadius,
      cornerIsExternal,
    });
    const {
      circleTangency: eict,
      lineTangency: eilt,
      theta: eit,
    } = getTangentCircle({
      cx,
      cy,
      radius: innerRadius,
      angle: endAngle,
      sign: -sign,
      isExternal: true,
      cornerRadius: innerCornerRadius,
      cornerIsExternal,
    });
    const innerArcAngle = cornerIsExternal
      ? Math.abs(startAngle - endAngle)
      : Math.abs(startAngle - endAngle) - sit - eit;

    if (innerArcAngle < 0 && cornerRadius === 0) {
      return `${path}L${cx},${cy}Z`;
    }

    path += roundTemplateLiteral`L${eilt.x},${eilt.y}
      A${innerCornerRadius},${innerCornerRadius},0,0,${+(sign < 0)},${eict.x},${eict.y}
      A${innerRadius},${innerRadius},0,${+(innerArcAngle > 180)},${+(sign > 0)},${sict.x},${sict.y}
      A${innerCornerRadius},${innerCornerRadius},0,0,${+(sign < 0)},${silt.x},${silt.y}Z`;
  } else {
    path += roundTemplateLiteral`L${cx},${cy}Z`;
  }

  return path;
};

interface SectorOwnProps {
  /**
   * The fill of the sector. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * Set the `color` of the fill object: there is no theme color to fall back to.
   *
   * @since 3.11
   * @example <Sector fill={{ color: "blue", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  /** A string, or Solid's structured class value (array / object). */
  class?: JSX.ClassValue;
  /** The x-coordinate of center. @default 0 */
  cx?: number;
  /** The y-coordinate of center. @default 0 */
  cy?: number;
  /** The inner radius of the sector. @default 0 */
  innerRadius?: number;
  /** The outer radius of the sector. @default 0 */
  outerRadius?: number;
  /** The start angle of the sector. @default 0 */
  startAngle?: number;
  /** The end angle of the sector. @default 0 */
  endAngle?: number;
  /**
   * The radius of corners.
   * If the sector is too narrow to fit the corners, they shrink to the largest radius that fits,
   * unless `forceCornerRadius` is set.
   * @default 0
   */
  cornerRadius?: number;
  /**
   * When true, a sector that is too narrow to fit its corners renders as a circle with the full cornerRadius,
   * instead of shrinking the corners to fit.
   * @default false
   */
  forceCornerRadius?: boolean;
  /**
   * When false (default), the rounded corners are inset within the
   * angle defined by `startAngle`/`endAngle`, keeping the sector within
   * its nominal bounds. When true, the corners extend beyond that
   * angle, making the sector appear visually wider at its rounded ends.
   */
  cornerIsExternal?: boolean;
}

/**
 * SVG cx, cy are `string | number | undefined`, but internally we use `number`, so we
 * override the types here.
 */
export type SectorProps = Omit<
  CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
  "cx" | "cy" | "class" | "fill"
> &
  SectorOwnProps;

/**
 * Renders a sector (pie-slice or donut-segment shape) from center
 * coordinates, inner/outer radius, and start/end angles. Used by polar
 * components such as Pie, RadialBar, and PolarGrid, and as the radial
 * cursor shape shown by Tooltip on polar charts.
 */
export const Sector = (props: SectorProps): JSX.Element => {
  const cx = (): number => props.cx ?? 0;
  const cy = (): number => props.cy ?? 0;
  const innerRadius = (): number => props.innerRadius ?? 0;
  const outerRadius = (): number => props.outerRadius ?? 0;
  const startAngle = (): number => props.startAngle ?? 0;
  const endAngle = (): number => props.endAngle ?? 0;
  const cornerRadius = (): number => props.cornerRadius ?? 0;
  const forceCornerRadius = (): boolean => props.forceCornerRadius ?? false;
  const cornerIsExternal = (): boolean => props.cornerIsExternal ?? false;

  const valid = (): boolean => !(outerRadius() < innerRadius() || startAngle() === endAngle());

  const path = (): string => {
    const deltaRadius = outerRadius() - innerRadius();
    const cr = getPercentValue(cornerRadius(), deltaRadius, 0, true);

    if (cr > 0 && Math.abs(startAngle() - endAngle()) < 360) {
      return getSectorWithCorner({
        cx: cx(),
        cy: cy(),
        innerRadius: innerRadius(),
        outerRadius: outerRadius(),
        cornerRadius: Math.min(cr, deltaRadius / 2),
        forceCornerRadius: forceCornerRadius(),
        cornerIsExternal: cornerIsExternal(),
        startAngle: startAngle(),
        endAngle: endAngle(),
      });
    }
    return getSectorPath({
      cx: cx(),
      cy: cy(),
      innerRadius: innerRadius(),
      outerRadius: outerRadius(),
      startAngle: startAngle(),
      endAngle: endAngle(),
    });
  };

  const fill = useShapeFill(() => props.fill);
  const rest = omit(props, "class");
  // Only the SVG, data and event keys of the props are read, once per change (F3).
  const restAttributes = createMemo(() => svgPropertiesAndEventsOfProps(rest), {
    equals: shallowEqual,
  });
  const computedAttributes = (): Record<string, unknown> => ({
    fill: fill.paint(),
    cx: cx(),
    cy: cy(),
    innerRadius: innerRadius(),
    outerRadius: outerRadius(),
    cornerRadius: cornerRadius(),
    forceCornerRadius: forceCornerRadius(),
    cornerIsExternal: cornerIsExternal(),
    startAngle: startAngle(),
    endAngle: endAngle(),
  });

  return (
    <>
      {fill.renderDefinition()}
      <Show when={valid()}>
        <path
          {...{ ...restAttributes(), ...svgPropertiesAndEvents(computedAttributes()) }}
          class={["recharts-sector", props.class]}
          d={path()}
        />
      </Show>
    </>
  );
};
