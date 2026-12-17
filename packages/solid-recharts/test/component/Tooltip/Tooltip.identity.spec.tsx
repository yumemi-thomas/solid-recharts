// recharts reconciles the default tooltip content on each move: DefaultTooltipContent keys its
// items by index (`tooltip-item-${i}`), so React keeps the box and its items and only changes
// their text. A function `content` is called again, as React re-renders it.
import { expect, it, vi } from "vitest";
import { flush } from "solid-js";
import { fireEvent, render } from "@solidjs/testing-library";
import { Line, LineChart, Tooltip, XAxis, YAxis } from "../../../src";
import { mockGetBoundingClientRect } from "../../helper/mockGetBoundingClientRect";

const data = Array.from({ length: 20 }, (_u, i) => ({
  name: `Page ${i}`,
  uv: 100 + i,
  pv: 50 + i,
}));

const move = (wrapper: Element, clientX: number): void => {
  fireEvent.mouseMove(wrapper, { clientX, clientY: 100 });
  vi.runOnlyPendingTimers();
  flush();
};

it("keeps the default tooltip content nodes while the pointer moves between points", () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const { container } = render(() => (
    <LineChart width={400} height={400} data={data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Tooltip />
      <Line dataKey="uv" isAnimationActive={false} />
      <Line dataKey="pv" isAnimationActive={false} />
    </LineChart>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("chart wrapper not rendered");
  move(wrapper, 150);
  const box = container.querySelector(".recharts-default-tooltip");
  const item = container.querySelector(".recharts-tooltip-item");
  const label = container.querySelector(".recharts-tooltip-label")?.textContent;
  expect(box).toBeTruthy();
  move(wrapper, 250);
  expect(container.querySelector(".recharts-default-tooltip")).toBe(box);
  expect(container.querySelector(".recharts-tooltip-item")).toBe(item);
  expect(container.querySelector(".recharts-tooltip-label")?.textContent).not.toBe(label);
});

it("calls a function content again on each move", () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const labels: unknown[] = [];
  const { container } = render(() => (
    <LineChart width={400} height={400} data={data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Tooltip
        content={(props) => {
          labels.push(props.label);
          return <div class="custom">{String(props.label)}</div>;
        }}
      />
      <Line dataKey="uv" isAnimationActive={false} />
    </LineChart>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("chart wrapper not rendered");
  move(wrapper, 150);
  move(wrapper, 250);
  expect(new Set(labels.filter((l) => l != null)).size).toBeGreaterThanOrEqual(2);
  expect(container.querySelector(".custom")?.textContent).toBe(String(labels.at(-1)));
});
