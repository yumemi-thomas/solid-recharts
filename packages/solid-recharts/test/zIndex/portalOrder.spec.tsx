// Not a recharts spec. Layers that share a zIndex keep the order React commits them in; the expected orders
// were captured from recharts 3.11.3 on React 19 in Chromium, rendering the same charts.
import { describe, expect, it } from "vitest";
import { createSignal, flush, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ZIndexLayer } from "../../src/zIndex/ZIndexLayer";
import { render } from "@solidjs/testing-library";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ComposedChart,
  ErrorBar,
  LabelList,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";
import { addPendingRange, heldBatchCount, placePendingRanges } from "../../src/zIndex/portalOrder";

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
  if (child.querySelector("[stroke=red]") != null) {
    return `${name}(red)`;
  }
  return child.querySelector("[stroke=blue]") == null ? name : `${name}(blue)`;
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
  it("moves a Line and its ErrorBar to the end of a layer when the Line's zIndex changes", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const [zIndex, setZIndex] = createSignal(400);
    const { container } = render(() => (
      <LineChart width={300} height={200} data={data}>
        <XAxis dataKey="name" />
        <Line dataKey="uv" stroke="red" zIndex={zIndex()} isAnimationActive={false}>
          <ErrorBar dataKey="e" isAnimationActive={false} />
        </Line>
        <Line dataKey="pv" stroke="blue" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    expect(layerOrder(container)[0]).toBe(
      "400: layer.errorBars | layer.line(red) | layer.line(blue)",
    );
    setZIndex(300);
    flush();
    expect(layerOrder(container).slice(0, 2)).toEqual([
      "300: layer.line(red)",
      "400: layer.line(blue) | layer.errorBars",
    ]);
    setZIndex(400);
    flush();
    expect(layerOrder(container)[0]).toBe(
      "400: layer.line(blue) | layer.errorBars | layer.line(red)",
    );
  });

  it("appends a Line that is hidden and shown again within one task", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const [hide, setHide] = createSignal(false);
    const { container } = render(() => (
      <LineChart width={300} height={200} data={data}>
        <XAxis dataKey="name" />
        <Line dataKey="uv" stroke="red" hide={hide()} isAnimationActive={false} />
        <Line dataKey="pv" stroke="blue" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    setHide(true);
    flush();
    setHide(false);
    flush();
    expect(layerOrder(container)[0]).toBe("400: layer.line(blue) | layer.line(red)");
  });

  it("renders an ErrorBar with zIndex 0 inside the line", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const { container } = render(() => (
      <LineChart width={300} height={200} data={data}>
        <Line dataKey="uv" isAnimationActive={false}>
          <ErrorBar dataKey="e" zIndex={0} isAnimationActive={false} />
        </Line>
      </LineChart>
    ));
    flush();
    const errorBars = container.querySelector(".recharts-errorBars");
    expect(errorBars?.parentElement?.getAttribute("class")).toBe("recharts-layer recharts-line");
  });
  it("renders a Bar's ErrorBar with zIndex 0 inside the rectangles, and removes it with the hidden Bar", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const [hide, setHide] = createSignal(false);
    const { container } = render(() => (
      <BarChart width={300} height={200} data={data}>
        <Bar dataKey="uv" hide={hide()} isAnimationActive={false}>
          <ErrorBar dataKey="e" zIndex={0} isAnimationActive={false} />
        </Bar>
      </BarChart>
    ));
    flush();
    const errorBars = (): Element | null => container.querySelector(".recharts-errorBars");
    expect(errorBars()?.parentElement?.getAttribute("class")).toBe(
      "recharts-layer recharts-bar-rectangles",
    );
    setHide(true);
    flush();
    expect(errorBars()).toBeNull();
  });

  it("puts a Bar's ErrorBar and labels in their layers as recharts does", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const { container } = render(() => (
      <BarChart width={300} height={200} data={data}>
        <XAxis dataKey="name" />
        <Bar dataKey="uv" label isAnimationActive={false}>
          <ErrorBar dataKey="e" isAnimationActive={false} />
        </Bar>
      </BarChart>
    ));
    flush();
    expect(layerOrder(container)).toEqual([
      "300: layer.bar",
      "400: layer.errorBars",
      "500: layer.cartesian-axis",
      "2000: cartesian-axis-tick-labels.xAxis-tick-labels | layer.label-list",
    ]);
  });
  it("removes the layer of a custom zIndex whose only user goes away in the update that mounts it", () => {
    mockGetBoundingClientRect({ width: 300, height: 200 });
    const [show, setShow] = createSignal(true);
    const HideOnSettle = (): JSX.Element => {
      onSettled(() => {
        setShow(false);
      });
      return undefined;
    };
    const { container } = render(() => (
      <LineChart width={300} height={200} data={data}>
        <Show when={show()}>
          <ZIndexLayer zIndex={777}>
            <g class="custom" />
          </ZIndexLayer>
        </Show>
        <HideOnSettle />
      </LineChart>
    ));
    flush();
    flush();
    expect(container.querySelector(".recharts-zIndex-layer_777")).toBeNull();
  });

  it("forgets an update once its last waiting layer is disposed", () => {
    const portal = document.createElement("div");
    const startMarker = document.createTextNode("");
    const first = document.createTextNode("");
    const last = document.createTextNode("");
    const endMarker = document.createTextNode("");
    portal.append(startMarker, first, last, endMarker);
    const placedTree = document.createComment("placed");
    const waitingTree = document.createComment("waiting");
    document.createElement("div").append(placedTree, waitingTree);
    const placed = { tree: placedTree, first, last, parent: undefined };
    const waiting = {
      tree: waitingTree,
      first: document.createTextNode(""),
      last: document.createTextNode(""),
      parent: undefined,
    };
    const dropPlaced = addPendingRange(placed);
    const dropWaiting = addPendingRange(waiting);
    placePendingRanges();
    expect(heldBatchCount()).toBe(1);
    dropWaiting();
    expect(heldBatchCount()).toBe(0);
    dropPlaced();
    expect(startMarker.parentNode).toBe(portal);
    expect(endMarker.parentNode).toBe(portal);
  });
});
