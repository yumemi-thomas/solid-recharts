// Not a recharts port: pins the element identity that recharts' keys give the grid lines
// (`line-${i}`, src/cartesian/CartesianGrid.tsx:341, 367) and the radius axis ticks
// (`tick-${entry.coordinate}`, src/polar/PolarRadiusAxis.tsx:386). React updates a keyed
// element in place when the geometry is computed again; it does not replace it.
import { describe, expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import {
  CartesianGrid,
  Line,
  LineChart,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  XAxis,
  YAxis,
} from "../../../src";

const data = [
  { name: "a", uv: 400, pv: 240 },
  { name: "b", uv: 300, pv: 456 },
  { name: "c", uv: 300, pv: 139 },
  { name: "d", uv: 200, pv: 980 },
];

describe("keyed grid lines and radius ticks", () => {
  it("CartesianGrid updates its line elements in place when the chart is resized", () => {
    const [width, setWidth] = createSignal(400);
    const { container } = render(() => (
      <LineChart width={width()} height={300} data={data}>
        <CartesianGrid />
        <XAxis dataKey="name" />
        <YAxis />
        <Line dataKey="uv" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    const lines = [...container.querySelectorAll(".recharts-cartesian-grid-vertical line")];
    expect(lines.length).toBeGreaterThan(0);
    const before = lines.map((line) => line.getAttribute("x1"));

    setWidth(500);
    flush();
    const after = [...container.querySelectorAll(".recharts-cartesian-grid-vertical line")];
    expect(after).toEqual(lines);
    expect(after.map((line) => line.getAttribute("x1"))).not.toEqual(before);
  });

  it("PolarRadiusAxis keeps the tick of a coordinate when a series is hidden", () => {
    const [hide, setHide] = createSignal(false);
    const { container } = render(() => (
      <RadarChart width={400} height={400} data={data}>
        <PolarRadiusAxis domain={[0, 1000]} />
        <Radar dataKey="uv" hide={hide()} isAnimationActive={false} />
        <Radar dataKey="pv" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();
    const ticks = [...container.querySelectorAll(".recharts-polar-radius-axis-tick")];
    expect(ticks.length).toBeGreaterThan(0);

    setHide(true);
    flush();
    expect([...container.querySelectorAll(".recharts-polar-radius-axis-tick")]).toEqual(ticks);
  });
});
