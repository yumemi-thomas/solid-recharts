// Ported from recharts 3.8.1 src/chart/RadarChart.tsx (commit 7a23854).
// `forwardRef`→`ref` prop; `resolveDefaultProps` reads an explicit `undefined` as the default.
// RadarChart-specific defaults: layout "centric", startAngle 90, endAngle -270.
import { omit } from "solid-js";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { polarCursorShapes } from "../component/Cursor";
import type { JSX } from "@solidjs/web";
import { arrayTooltipSearcher } from "../state/optionsSlice";
import { PolarChartImpl } from "./PolarChart";
import { PolarChartProps, TooltipEventType } from "../util/types";

const allowedTooltipTypes: ReadonlyArray<TooltipEventType> = ["axis"];

const defaultRadarChartProps = {
  layout: "centric",
  startAngle: 90,
  endAngle: -270,
} as const satisfies Partial<PolarChartProps>;

export interface RadarChartProps<DataPointType = unknown> extends PolarChartProps<DataPointType> {
  ref?: SVGSVGElement | ((el: SVGSVGElement) => void);
}

export function RadarChart<DataPointType = unknown>(
  props: RadarChartProps<DataPointType>,
): JSX.Element {
  const categoricalChartProps = resolveDefaultProps(omit(props, "ref"), defaultRadarChartProps);

  return (
    <PolarChartImpl
      cursorShapes={polarCursorShapes}
      chartName="RadarChart"
      defaultTooltipEventType="axis"
      validateTooltipEventTypes={allowedTooltipTypes}
      tooltipPayloadSearcher={arrayTooltipSearcher}
      categoricalChartProps={categoricalChartProps}
      ref={props.ref}
    />
  );
}
