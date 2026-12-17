// recharts keys each dot by index (Dots.tsx:138) inside a JavascriptAnimate keyed by the animation id
// (AnimatedItems.tsx:168-176): within one animation, React keeps a dot's <circle> from frame to frame
// and only changes its attributes. (New data starts a new animation, which re-mounts the dots there
// as here.)
import { expect, it, vi } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { Area, AreaChart, Line, LineChart, XAxis, YAxis } from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

const makeData = (size: number, bump = 0) =>
  Array.from({ length: size }, (_u, i) => ({
    name: `Page ${i}`,
    uv: 100 + ((i * 37) % 200) + bump,
  }));

const advanceFrame = (): void => {
  vi.advanceTimersByTime(100);
  flush();
};

it("keeps the line dot nodes across the frames of an animation", () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const { container } = render(() => (
    <LineChart width={400} height={400} data={makeData(50)}>
      <XAxis dataKey="name" />
      <YAxis />
      <Line dataKey="uv" isAnimationActive />
    </LineChart>
  ));
  flush();
  advanceFrame();
  const before = container.querySelectorAll(".recharts-line-dot")[10];
  expect(before).toBeTruthy();
  for (let frame = 0; frame < 5; frame++) {
    advanceFrame();
    expect(container.querySelectorAll(".recharts-line-dot")[10]).toBe(before);
  }
});

it("keeps the area dot nodes across the frames of a data change animation", () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const [data, setData] = createSignal(makeData(50));
  const { container } = render(() => (
    <AreaChart width={400} height={400} data={data()}>
      <XAxis dataKey="name" />
      <YAxis domain={[0, 400]} />
      <Area dataKey="uv" dot isAnimationActive />
    </AreaChart>
  ));
  flush();
  for (let frame = 0; frame < 20; frame++) {
    advanceFrame();
  }
  setData(makeData(50, 80));
  flush();
  advanceFrame();
  const before = container.querySelectorAll(".recharts-area-dot")[10];
  const cy = before?.getAttribute("cy");
  expect(before).toBeTruthy();
  advanceFrame();
  advanceFrame();
  const after = container.querySelectorAll(".recharts-area-dot")[10];
  expect(after).toBe(before);
  expect(after?.getAttribute("cy")).not.toBe(cy);
});
