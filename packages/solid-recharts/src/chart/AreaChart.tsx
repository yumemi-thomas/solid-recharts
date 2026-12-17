// Ported from recharts 3.11.3 src/chart/AreaChart.tsx.
// `forwardRef` → `ref` prop; thin user-facing wrapper over CartesianChart
// (mirrors LineChart — differs only in chartName / allowed tooltip event types).
import { axisCursorShapes } from "../component/Cursor";
import type { JSX } from "@solidjs/web";
import { arrayTooltipSearcher } from "../state/optionsSlice";
import { CartesianChartImpl } from "./CartesianChart";
import { CartesianChartProps, TooltipEventType } from "../util/types";

const allowedTooltipTypes: ReadonlyArray<TooltipEventType> = ["axis"];

export interface AreaChartProps<
  DataPointType = unknown,
> extends CartesianChartProps<DataPointType> {
  ref?: SVGSVGElement | ((el: SVGSVGElement) => void);
}

export function AreaChart<DataPointType = unknown>(
  props: AreaChartProps<DataPointType>,
): JSX.Element {
  return (
    <CartesianChartImpl
      cursorShapes={axisCursorShapes}
      chartName="AreaChart"
      defaultTooltipEventType="axis"
      validateTooltipEventTypes={allowedTooltipTypes}
      tooltipPayloadSearcher={arrayTooltipSearcher}
      categoricalChartProps={props}
      ref={props.ref}
    />
  );
}
