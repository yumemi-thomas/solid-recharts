// recharts keys each angle-axis tick by `tick-${entry.coordinate}` (PolarAngleAxis.tsx:454-458), so when
// a data value changes React keeps the tick nodes and only updates what differs. The port keeps them too.
import { expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart } from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

const makeData = (size: number, prefix = "Page") =>
  Array.from({ length: size }, (_u, i) => ({
    name: `${prefix} ${i}`,
    uv: 100 + ((i * 37) % 200),
  }));

it("keeps its tick nodes when one data value changes", () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const initial = makeData(20);
  const [data, setData] = createSignal(initial);
  const { container } = render(() => (
    <RadarChart width={400} height={400} data={data()}>
      <PolarGrid />
      <PolarAngleAxis dataKey="name" />
      <Radar dataKey="uv" isAnimationActive={false} />
    </RadarChart>
  ));
  flush();
  const before = container.querySelectorAll(".recharts-polar-angle-axis-tick")[5];
  expect(before).toBeTruthy();
  setData(initial.map((d, i) => (i === 3 ? { ...d, uv: d.uv + 1 } : d)));
  flush();
  expect(container.querySelectorAll(".recharts-polar-angle-axis-tick")[5]).toBe(before);
});

it("updates the tick labels in place when the category names change", () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const [data, setData] = createSignal(makeData(6));
  const { container } = render(() => (
    <RadarChart width={400} height={400} data={data()}>
      <PolarAngleAxis dataKey="name" />
      <Radar dataKey="uv" isAnimationActive={false} />
    </RadarChart>
  ));
  flush();
  setData(makeData(6, "Item"));
  flush();
  const labels = Array.from(
    container.querySelectorAll(".recharts-polar-angle-axis-tick-value"),
  ).map((el) => el.textContent);
  expect(labels).toEqual(["Item 0", "Item 1", "Item 2", "Item 3", "Item 4", "Item 5"]);
});
