// Not a ported spec. recharts resolves these defaults with resolveDefaultProps, where an explicit
// `undefined` reads as the default (src/chart/RadarChart.tsx:46, PieChart.tsx:24, RadialBarChart.tsx:25,
// src/polar/PolarAngleAxis.tsx:511, PolarRadiusAxis.tsx:449, src/cartesian/ZAxis.tsx:128). A wrapper that
// forwards its own optional props (`startAngle={props.startAngle}`) relies on it.
import { describe, expect, it } from "vitest";
import { flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import {
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "../../src";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { selectChartLayout } from "../../src/context/chartLayoutContext";
import { selectPolarOptions } from "../../src/state/selectors/polarAxisSelectors";
import type { RechartsRootState } from "../../src/state/store";

const data = [
  { name: "a", y: 2 },
  { name: "b", y: 4 },
  { name: "c", y: 3 },
];

describe("charts", () => {
  it("RadarChart: startAngle/endAngle passed as undefined keep the defaults", () => {
    const { container } = render(() => (
      <RadarChart width={300} height={200} data={data} startAngle={undefined} endAngle={undefined}>
        <PolarAngleAxis dataKey="name" />
        <Radar dataKey="y" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();
    // recharts 3.11.3 in Chromium
    expect(container.querySelector(".recharts-radar-polygon path")?.getAttribute("d")).toBe(
      "M150,62L215.8179,138L100.6366,128.5L150,62Z",
    );
  });

  it("PieChart: layout passed as undefined stays centric", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <PieChart width={300} height={200} layout={undefined}>
        <Pie data={data} dataKey="y" isAnimationActive={false} />
        {props.children}
      </PieChart>
    ));
    const { spy } = renderTestCase(selectChartLayout);
    expect(spy).toHaveBeenLastCalledWith("centric");
  });

  it("RadialBarChart: angles passed as undefined keep the defaults", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <RadialBarChart
        width={300}
        height={200}
        data={data}
        startAngle={undefined}
        endAngle={undefined}
        layout={undefined}
      >
        <RadialBar dataKey="y" isAnimationActive={false} />
        {props.children}
      </RadialBarChart>
    ));
    const { spy } = renderTestCase((state: RechartsRootState) => {
      const options = selectPolarOptions(state);
      return {
        startAngle: options?.startAngle,
        endAngle: options?.endAngle,
        layout: selectChartLayout(state),
      };
    });
    expect(spy).toHaveBeenLastCalledWith({ startAngle: 0, endAngle: 360, layout: "radial" });
  });
});

describe("polar axes", () => {
  const axisData = [
    { n: "A", v: 120 },
    { n: "B", v: 98 },
    { n: "C", v: 86 },
    { n: "D", v: 99 },
    { n: "E", v: 85 },
  ];

  it("uses the defaults for props passed as explicit undefined", () => {
    const { container } = render(() => (
      <RadarChart width={300} height={300} data={axisData}>
        <PolarAngleAxis dataKey="n" orientation={undefined} />
        <PolarRadiusAxis angle={undefined} />
        <Radar dataKey="v" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();
    const line = container.querySelector(".recharts-polar-radius-axis-line");
    expect(line?.getAttribute("x1")).toBe("150");
    expect(line?.getAttribute("x2")).toBe("266");
    expect(container.querySelectorAll(".recharts-polar-radius-axis-tick-value")).toHaveLength(5);
    // the tick at 72° (B) is anchored "start" with orientation "outer"
    const angleTexts = container.querySelectorAll(".recharts-polar-angle-axis-tick-value");
    expect(angleTexts[1]?.getAttribute("text-anchor")).toBe("start");
  });
});

describe("ZAxis", () => {
  it("stores the default settings for props passed as explicit undefined", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <ScatterChart width={300} height={200}>
        <XAxis dataKey="y" />
        <YAxis dataKey="y" />
        <ZAxis zAxisId={undefined} range={undefined} scale={undefined} type={undefined} />
        <Scatter data={data} isAnimationActive={false} />
        {props.children}
      </ScatterChart>
    ));
    // The registered settings themselves: a lookup by id falls back to the implicit axis.
    const { spy } = renderTestCase((state: RechartsRootState) =>
      Object.values(state.cartesianAxis.zAxis),
    );
    expect(spy).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 0, range: [64, 64], scale: "auto", type: "number" }),
    ]);
  });
});
