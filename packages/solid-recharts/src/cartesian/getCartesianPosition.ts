// Ported from recharts 3.11.3 src/cartesian/getCartesianPosition.tsx.
// Pure geometry — no framework surface — so behavior is byte-identical to recharts.
import { getPercentValue, isNumber, isPercent } from "../util/DataUtils";
import { CartesianViewBoxRequired, Percent, TrapezoidViewBox } from "../util/types";
import { TextAnchor, TextVerticalAnchor } from "../component/Text";
import { cartesianViewBoxToTrapezoid } from "../context/chartLayoutContext";

export type CartesianLabelPosition =
  | "top"
  | "left"
  | "right"
  | "bottom"
  | "inside"
  | "outside"
  | "insideLeft"
  | "insideRight"
  | "insideTop"
  | "insideBottom"
  | "insideTopLeft"
  | "insideBottomLeft"
  | "insideTopRight"
  | "insideBottomRight"
  | "insideStart"
  | "insideEnd"
  | "end"
  | "center"
  | "centerTop"
  | "centerBottom"
  | "middle"
  | {
      x?: number | string;
      y?: number | string;
    };

export type CartesianPosition =
  | "top"
  | "left"
  | "right"
  | "bottom"
  | "center"
  | "insideLeft"
  | "insideRight"
  | "insideTop"
  | "insideBottom"
  | "insideTopLeft"
  | "insideBottomLeft"
  | "insideTopRight"
  | "insideBottomRight"
  | { x: number | Percent; y: number | Percent };

export type GetCartesianPositionOptions = {
  viewBox: TrapezoidViewBox | CartesianViewBoxRequired;
  parentViewBox?: CartesianViewBoxRequired;
  /** The offset to the specified "position". Direction depends on the position. */
  offset?: number;
  /** The position of the element relative to the view box. */
  position?: CartesianLabelPosition;
  /**
   * If true, the returned width and height are clamped to keep the element within
   * the parentViewBox (prevents labels from overflowing the chart area).
   */
  clamp?: boolean;
};

export type CalculatedCartesianPosition = {
  x: number;
  y: number;
  horizontalAnchor: TextAnchor;
  verticalAnchor: TextVerticalAnchor;
  width?: number;
  height?: number;
};

/**
 * Calculates the position and alignment for a generic element in a Cartesian
 * coordinate system.
 */
export const getCartesianPosition = (
  options: GetCartesianPositionOptions,
): CalculatedCartesianPosition => {
  const { viewBox, position, offset = 0, parentViewBox: parentViewBoxFromOptions, clamp } = options;

  const { x, y, height, upperWidth, lowerWidth } = cartesianViewBoxToTrapezoid(viewBox);

  // Funnel.tsx provides a viewBox where `x` is the top-left of the trapezoid shape.
  const upperX = x;
  // The trapezoid is centered, so we calculate the other corners from the top-left.
  const lowerX = x + (upperWidth - lowerWidth) / 2;
  // middleX is the x-coordinate of the left edge at the vertical midpoint.
  const middleX = (upperX + lowerX) / 2;
  // The width of the trapezoid at its vertical midpoint.
  const midHeightWidth = (upperWidth + lowerWidth) / 2;
  // The center x-coordinate is constant for the entire height of the trapezoid.
  const centerX = upperX + upperWidth / 2;

  // Vertical offsets/inverts based on the value being positive or negative,
  // so labels position correctly for bars with negative height.
  const verticalSign = height >= 0 ? 1 : -1;
  const verticalOffset = verticalSign * offset;
  const verticalEnd = verticalSign > 0 ? "end" : "start";
  const verticalStart = verticalSign > 0 ? "start" : "end";

  // Horizontal offsets/inverts based on the value being positive or negative.
  const horizontalSign = upperWidth >= 0 ? 1 : -1;
  const horizontalOffset = horizontalSign * offset;
  const horizontalEnd = horizontalSign > 0 ? "end" : "start";
  const horizontalStart = horizontalSign > 0 ? "start" : "end";

  const parentViewBox = parentViewBoxFromOptions;

  if (position === "top") {
    const result: CalculatedCartesianPosition = {
      x: upperX + upperWidth / 2,
      y: y - verticalOffset,
      horizontalAnchor: "middle",
      verticalAnchor: verticalEnd,
    };
    if (clamp && parentViewBox) {
      result.height = Math.max(y - parentViewBox.y, 0);
      result.width = upperWidth;
    }
    return result;
  }

  if (position === "bottom") {
    const result: CalculatedCartesianPosition = {
      x: lowerX + lowerWidth / 2,
      y: y + height + verticalOffset,
      horizontalAnchor: "middle",
      verticalAnchor: verticalStart,
    };
    if (clamp && parentViewBox) {
      result.height = Math.max(parentViewBox.y + parentViewBox.height - (y + height), 0);
      result.width = lowerWidth;
    }
    return result;
  }

  if (position === "left") {
    const result: CalculatedCartesianPosition = {
      x: middleX - horizontalOffset,
      y: y + height / 2,
      horizontalAnchor: horizontalEnd,
      verticalAnchor: "middle",
    };
    if (clamp && parentViewBox) {
      result.width = Math.max(result.x - parentViewBox.x, 0);
      result.height = height;
    }
    return result;
  }

  if (position === "right") {
    const result: CalculatedCartesianPosition = {
      x: middleX + midHeightWidth + horizontalOffset,
      y: y + height / 2,
      horizontalAnchor: horizontalStart,
      verticalAnchor: "middle",
    };
    if (clamp && parentViewBox) {
      result.width = Math.max(parentViewBox.x + parentViewBox.width - result.x, 0);
      result.height = height;
    }
    return result;
  }

  const sizeAttrs = clamp && parentViewBox ? { width: midHeightWidth, height } : {};

  if (position === "insideLeft") {
    return {
      x: middleX + horizontalOffset,
      y: y + height / 2,
      horizontalAnchor: horizontalStart,
      verticalAnchor: "middle",
      ...sizeAttrs,
    };
  }

  if (position === "insideRight") {
    return {
      x: middleX + midHeightWidth - horizontalOffset,
      y: y + height / 2,
      horizontalAnchor: horizontalEnd,
      verticalAnchor: "middle",
      ...sizeAttrs,
    };
  }

  if (position === "insideTop") {
    return {
      x: upperX + upperWidth / 2,
      y: y + verticalOffset,
      horizontalAnchor: "middle",
      verticalAnchor: verticalStart,
      ...sizeAttrs,
    };
  }

  if (position === "insideBottom") {
    return {
      x: lowerX + lowerWidth / 2,
      y: y + height - verticalOffset,
      horizontalAnchor: "middle",
      verticalAnchor: verticalEnd,
      ...sizeAttrs,
    };
  }

  if (position === "insideTopLeft") {
    return {
      x: upperX + horizontalOffset,
      y: y + verticalOffset,
      horizontalAnchor: horizontalStart,
      verticalAnchor: verticalStart,
      ...sizeAttrs,
    };
  }

  if (position === "insideTopRight") {
    return {
      x: upperX + upperWidth - horizontalOffset,
      y: y + verticalOffset,
      horizontalAnchor: horizontalEnd,
      verticalAnchor: verticalStart,
      ...sizeAttrs,
    };
  }

  if (position === "insideBottomLeft") {
    return {
      x: lowerX + horizontalOffset,
      y: y + height - verticalOffset,
      horizontalAnchor: horizontalStart,
      verticalAnchor: verticalEnd,
      ...sizeAttrs,
    };
  }

  if (position === "insideBottomRight") {
    return {
      x: lowerX + lowerWidth - horizontalOffset,
      y: y + height - verticalOffset,
      horizontalAnchor: horizontalEnd,
      verticalAnchor: verticalEnd,
      ...sizeAttrs,
    };
  }

  if (
    !!position &&
    typeof position === "object" &&
    (isNumber(position.x) || isPercent(position.x)) &&
    (isNumber(position.y) || isPercent(position.y))
  ) {
    // Percentage x is approximated against the mid-height width (the trapezoid
    // width changes with y; recharts notes this as a known approximation).
    return {
      x: x + getPercentValue(position.x, midHeightWidth),
      y: y + getPercentValue(position.y, height),
      horizontalAnchor: "end",
      verticalAnchor: "end",
      ...sizeAttrs,
    };
  }

  return {
    x: centerX,
    y: y + height / 2,
    horizontalAnchor: "middle",
    verticalAnchor: "middle",
    ...sizeAttrs,
  };
};

const outsidePositions: ReadonlyArray<CartesianPosition> = ["top", "left", "right", "bottom"];

/**
 * Returns true for positions outside of the view box: `top`, `left`, `right`, `bottom`, and `{ x, y }` objects.
 * Every other position, including no position, is inside of the view box.
 * Label positions that {@link getCartesianPosition} does not know, such as `outside`, render at the center.
 *
 * @param position Legend or label position
 * @returns true if the position is outside of the view box
 */
export function isOutsidePosition(
  position: CartesianPosition | CartesianLabelPosition | undefined,
): boolean {
  if (position == null) {
    return false;
  }
  return typeof position === "object" || outsidePositions.some((p) => p === position);
}
