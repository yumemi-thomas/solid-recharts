// Ported from recharts 3.11.3 src/util/FunnelUtils.tsx.
// Deviation: no element-form `option`, because Solid has no cloneElement.
import type { JSX } from "@solidjs/web";
import { Trapezoid } from "../shape/Trapezoid";
import { Shape } from "./ActiveShapeUtils";
import type { ActiveShape, ShapeAnimationProps } from "./types";
import type { FunnelTrapezoidItem } from "../cartesian/Funnel";

export const defaultFunnelShape = Trapezoid;

type FunnelTrapezoidShapeProps = FunnelTrapezoidItem & ShapeAnimationProps & { isActive: boolean };

export type FunnelTrapezoidProps = {
  option: ActiveShape<FunnelTrapezoidShapeProps, SVGPathElement> | undefined;
} & FunnelTrapezoidShapeProps;

export function FunnelTrapezoid(props: FunnelTrapezoidProps): JSX.Element {
  const shapeProps = (): FunnelTrapezoidShapeProps => {
    // the `id` of a data entry never reaches the DOM, it would be a duplicate
    const { option: _option, id: _id, ...rest } = props;
    return rest;
  };
  return (
    <Shape<FunnelTrapezoidShapeProps, SVGPathElement>
      option={props.option}
      DefaultShape={defaultFunnelShape}
      shapeProps={shapeProps()}
    />
  );
}
