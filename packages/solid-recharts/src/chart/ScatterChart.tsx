// Ported from recharts 3.11.3 src/chart/ScatterChart.tsx.
// `forwardRef` → `ref` prop; thin user-facing wrapper over CartesianChart.
import { Cross } from "../shape/Cross";
import type { JSX } from "@solidjs/web";
import { arrayTooltipSearcher } from "../state/optionsSlice";
import { CartesianChartImpl } from "./CartesianChart";
import { CartesianChartProps, TooltipEventType } from "../util/types";

const allowedTooltipTypes: ReadonlyArray<TooltipEventType> = ["item"];

export interface ScatterChartProps<
  DataPointType = unknown,
> extends CartesianChartProps<DataPointType> {
  ref?: SVGSVGElement | ((el: SVGSVGElement) => void);
}

export function ScatterChart<DataPointType = unknown>(
  props: ScatterChartProps<DataPointType>,
): JSX.Element {
  return (
    <CartesianChartImpl
      cursorShapes={{ Cross }}
      chartName="ScatterChart"
      defaultTooltipEventType="item"
      validateTooltipEventTypes={allowedTooltipTypes}
      tooltipPayloadSearcher={arrayTooltipSearcher}
      categoricalChartProps={props}
      ref={props.ref}
    />
  );
}
