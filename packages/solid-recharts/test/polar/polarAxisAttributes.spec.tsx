// recharts spreads `svgPropertiesNoEvents(props)` on the polar axis lines, tick lines and tick texts and on the
// concentric grid shapes, and its props hold the view box and the defaults, so `angle`, `cx`, `cy`, `orientation`
// and `radius` reach the DOM: PolarAngleAxis.tsx:379-397, 421-431; PolarRadiusAxis.tsx:318-342, 361-378;
// PolarGrid.tsx:190-218. The expected values are recharts 3.11.3's output in Chromium.
import { describe, expect, it } from "vitest";
import { flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart } from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

const radar = [
  { s: "Math", A: 120 },
  { s: "Chinese", A: 98 },
  { s: "English", A: 86 },
  { s: "Geography", A: 99 },
  { s: "Physics", A: 85 },
  { s: "History", A: 65 },
];

describe("polar axes and grid forward the axis props as DOM attributes, as recharts does", () => {
  const renderRadar = () =>
    render(() => (
      <RadarChart width={400} height={400} data={radar} outerRadius={140}>
        <PolarGrid gridType="circle" />
        <PolarAngleAxis dataKey="s" />
        <PolarRadiusAxis angle={30} domain={[0, 150]} tickCount={4} />
        <Radar dataKey="A" isAnimationActive={false} />
      </RadarChart>
    ));

  it("PolarGrid concentric circles carry radius", () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const { container } = renderRadar();
    flush();
    const radii = [...container.querySelectorAll(".recharts-polar-grid-concentric-circle")].map(
      (c) => c.getAttribute("radius"),
    );
    expect(radii[3]).toBe("140");
  });

  it("PolarAngleAxis line, tick lines and tick texts carry cx, cy, radius, orientation (and angle on lines)", () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const { container } = renderRadar();
    flush();
    const axisLine = container.querySelector(".recharts-polar-angle-axis-line");
    const tickLine = container.querySelector(".recharts-polar-angle-axis-tick-line");
    const tickText = container.querySelector(".recharts-polar-angle-axis-tick-value");
    expect(
      [axisLine, tickLine].map((e) =>
        ["angle", "cx", "cy", "orientation", "radius"].map((a) => e?.getAttribute(a)),
      ),
    ).toEqual([
      ["0", "200", "200", "outer", "140"],
      ["0", "200", "200", "outer", "140"],
    ]);
    expect(["cx", "cy", "orientation", "radius"].map((a) => tickText?.getAttribute(a))).toEqual([
      "200",
      "200",
      "outer",
      "140",
    ]);
  });

  it("PolarRadiusAxis line and tick texts carry orientation (and cx, cy on texts)", () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const { container } = renderRadar();
    flush();
    expect(
      container.querySelector(".recharts-polar-radius-axis-line")?.getAttribute("orientation"),
    ).toBe("right");
    const text = container.querySelector(".recharts-polar-radius-axis-tick-value");
    expect(["cx", "cy", "orientation"].map((a) => text?.getAttribute(a))).toEqual([
      "200",
      "200",
      "right",
    ]);
  });
});
