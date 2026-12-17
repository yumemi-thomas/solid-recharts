// Not a recharts spec. Layers that share a zIndex keep the order React commits them in; the expected orders
// were captured from recharts 3.11.3 on React 19 in Chromium, rendering the same charts.
import { describe, expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import {
  Area,
  AreaChart,
  Bar,
  ComposedChart,
  ErrorBar,
  LabelList,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

const data = [
  { name: "A", uv: 4, pv: 2, e: 1 },
  { name: "B", uv: 3, pv: 5, e: 1 },
  { name: "C", uv: 6, pv: 1, e: 2 },
];

function describeChild(child: Element): string {
  const name = (child.getAttribute("class") ?? child.tagName)
    .replace(/recharts-/g, "")
    .split(" ")
    .slice(0, 2)
    .join(".");
  return child.querySelector("[stroke=red]") == null ? name : `${name}(red)`;
}

function layerOrder(container: Element): string[] {
  return [...container.querySelectorAll("g[class^=recharts-zIndex-layer]")]
    .map(
      (layer) =>
        `${(layer.getAttribute("class") ?? "").replace("recharts-zIndex-layer_", "")}: ${[
          ...layer.children,
        ]
          .map(describeChild)
          .join(" | ")}`,
    )
    .filter((line) => !line.endsWith(": "));
}

const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

describe("order of layers that share a zIndex", () => {
  it("puts the ErrorBar of a Line before the line, as it is nested in the line's layer", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const { container } = render(() => (
      <LineChart width={300} height={200} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Line dataKey="uv" label isAnimationActive={false}>
          <ErrorBar dataKey="e" />
        </Line>
      </LineChart>
    ));
    flush();
    expect(layerOrder(container)).toEqual([
      "400: layer.errorBars | layer.line",
      "500: layer.cartesian-axis | layer.cartesian-axis",
      "600: layer.line-dots",
      "2000: cartesian-axis-tick-labels.xAxis-tick-labels | cartesian-axis-tick-labels.yAxis-tick-labels | layer.label-list",
    ]);
  });

  it("puts axis tick labels before a LabelList of an item that comes later in the tree", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const { container } = render(() => (
      <AreaChart width={300} height={200} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Area dataKey="uv" isAnimationActive={false}>
          <LabelList dataKey="uv" />
        </Area>
        <Bar dataKey="pv" />
      </AreaChart>
    ));
    flush();
    expect(layerOrder(container)).toEqual([
      "100: layer.area",
      "300: layer.bar",
      "500: layer.cartesian-axis | layer.cartesian-axis",
      "2000: cartesian-axis-tick-labels.xAxis-tick-labels | cartesian-axis-tick-labels.yAxis-tick-labels | layer.label-list",
    ]);
  });

  it("puts the labels of an item before axis tick labels that come later in the tree", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const { container } = render(() => (
      <ComposedChart width={300} height={200} data={data}>
        <Bar dataKey="pv" label isAnimationActive={false} />
        <XAxis dataKey="name" />
        <Line dataKey="uv" isAnimationActive={false} />
      </ComposedChart>
    ));
    flush();
    expect(layerOrder(container)).toEqual([
      "300: layer.bar",
      "400: layer.line",
      "500: layer.cartesian-axis",
      "600: layer.line-dots",
      "2000: layer.label-list | cartesian-axis-tick-labels.xAxis-tick-labels",
    ]);
  });

  it("appends the layer of an item that is shown again, after the layers that stayed", async () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const [hide, setHide] = createSignal(false);
    const { container } = render(() => (
      <LineChart width={300} height={200} data={data}>
        <XAxis dataKey="name" />
        <Line dataKey="uv" hide={hide()} stroke="red" isAnimationActive={false} />
        <Line dataKey="pv" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    expect(layerOrder(container)).toEqual([
      "400: layer.line(red) | layer.line",
      "500: layer.cartesian-axis",
      "600: layer.line-dots(red) | layer.line-dots",
      "2000: cartesian-axis-tick-labels.xAxis-tick-labels",
    ]);
    await nextTask();
    setHide(true);
    flush();
    await nextTask();
    setHide(false);
    flush();
    expect(layerOrder(container)).toEqual([
      "400: layer.line | layer.line(red)",
      "500: layer.cartesian-axis",
      "600: layer.line-dots(red) | layer.line-dots",
      "2000: cartesian-axis-tick-labels.xAxis-tick-labels",
    ]);
  });
});
