// Ported from recharts 3.8.1 src/chart/PieChart.tsx (commit 7a23854).
// `forwardRef` → `ref` prop; the user-facing convenience wrapper over PolarChart.
// `resolveDefaultProps` is a lazy view (it does not evaluate the `children` getter)
// where an explicit `undefined` reads as the default. PieChart-specific defaults
// (layout "centric", startAngle 0, endAngle 360) win over PolarChart's polar
// defaults. `ref` is omitted from categoricalChartProps and passed separately,
// mirroring the reference's forwardRef split.
import { omit } from "solid-js";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import type { JSX } from "@solidjs/web";
import { arrayTooltipSearcher } from "../state/optionsSlice";
import { PolarChartImpl } from "./PolarChart";
import { PolarChartProps, TooltipEventType } from "../util/types";

const allowedTooltipTypes: ReadonlyArray<TooltipEventType> = ["item"];

const defaultPieChartProps = {
  layout: "centric",
  startAngle: 0,
  endAngle: 360,
} as const satisfies Partial<PolarChartProps>;

export interface PieChartProps<DataPointType = unknown> extends PolarChartProps<DataPointType> {
  ref?: SVGSVGElement | ((el: SVGSVGElement) => void);
}

export function PieChart<DataPointType = unknown>(
  props: PieChartProps<DataPointType>,
): JSX.Element {
  const categoricalChartProps = resolveDefaultProps(omit(props, "ref"), defaultPieChartProps);

  return (
    <PolarChartImpl
      chartName="PieChart"
      defaultTooltipEventType="item"
      validateTooltipEventTypes={allowedTooltipTypes}
      tooltipPayloadSearcher={arrayTooltipSearcher}
      categoricalChartProps={categoricalChartProps}
      ref={props.ref}
    />
  );
}
