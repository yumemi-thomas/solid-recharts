// Not a recharts port. recharts re-reads its props, theme, and zoom viewport on every render;
// these tests pin that the axes, the grid, the reference elements, and the Brush follow them at runtime.
import type { JSX } from "@solidjs/web";
import { fireEvent, render } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import {
  Brush,
  CartesianGrid,
  Line,
  LineChart,
  RechartsThemeProvider,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
  linearGradient,
} from "../../src";
import { useAppStore } from "../../src/state/hooks";
import type { RechartsStore } from "../../src/state/store";
import type { RechartsTheme } from "../../src/theme/RechartsTheme";
import { assertNotNull } from "../helper/assertNotNull";

const data = [
  { name: "A", value: 10 },
  { name: "B", value: 20 },
  { name: "C", value: 30 },
  { name: "D", value: 40 },
];

const MyChart = (props: { children: JSX.Element }): JSX.Element => (
  <LineChart width={400} height={300} data={data}>
    {props.children}
    <Line dataKey="value" isAnimationActive={false} />
  </LineChart>
);

function attribute(container: HTMLElement, selector: string, name: string): string | null {
  const element = container.querySelector(selector);
  assertNotNull(element);
  return element.getAttribute(name);
}

const themeOf = (color: string): RechartsTheme => ({
  graphicalItems: [],
  axis: { stroke: color },
  grid: { stroke: color, fill: color },
  reference: { fill: color, stroke: color },
  brush: { fill: color, stroke: color },
});

const themedAttributes: ReadonlyArray<readonly [selector: string, attribute: string]> = [
  [".recharts-cartesian-axis-line", "stroke"],
  [".recharts-cartesian-axis-tick-line", "stroke"],
  [".recharts-cartesian-grid-horizontal line", "stroke"],
  [".recharts-cartesian-grid-bg", "fill"],
  [".recharts-reference-line-line", "stroke"],
  [".recharts-reference-area-rect", "fill"],
  [".recharts-reference-dot-dot", "fill"],
  [".recharts-brush > rect", "fill"],
  [".recharts-brush-slide", "fill"],
];

describe("axes, grid, reference elements, and Brush at runtime", () => {
  it("follow a theme that changes", () => {
    const [theme, setTheme] = createSignal(themeOf("red"));
    const ThemedChart = (): JSX.Element => (
      <RechartsThemeProvider value={theme()}>
        <MyChart>
          <CartesianGrid />
          <XAxis dataKey="name" />
          <YAxis />
          <ReferenceLine y={20} />
          <ReferenceArea y1={10} y2={20} />
          <ReferenceDot x="B" y={20} r={5} />
          <Brush />
        </MyChart>
      </RechartsThemeProvider>
    );
    const { container } = render(() => <ThemedChart />);
    flush();
    themedAttributes.forEach(([selector, name]) => {
      expect([selector, attribute(container, selector, name)]).toEqual([selector, "red"]);
    });

    setTheme(themeOf("blue"));
    flush();
    themedAttributes.forEach(([selector, name]) => {
      expect([selector, attribute(container, selector, name)]).toEqual([selector, "blue"]);
    });
  });

  it("follow explicit styles that are set and removed again", () => {
    const [color, setColor] = createSignal<string | undefined>("green");
    const { container } = render(() => (
      <RechartsThemeProvider value={themeOf("red")}>
        <MyChart>
          <CartesianGrid stroke={color()} fill={color()} />
          <XAxis dataKey="name" />
          <YAxis />
          <ReferenceLine y={20} stroke={color()} />
          <ReferenceArea y1={10} y2={20} fill={color()} />
          <ReferenceDot x="B" y={20} r={5} fill={color()} />
          <Brush fill={color()} stroke={color()} />
        </MyChart>
      </RechartsThemeProvider>
    ));
    flush();
    const explicit = themedAttributes.filter(([selector]) => !selector.includes("axis"));
    explicit.forEach(([selector, name]) => {
      expect([selector, attribute(container, selector, name)]).toEqual([selector, "green"]);
    });

    setColor(undefined);
    flush();
    explicit.forEach(([selector, name]) => {
      expect([selector, attribute(container, selector, name)]).toEqual([selector, "red"]);
    });
  });

  it("move the reference elements with their position, and hide them outside the domain", () => {
    const [y, setY] = createSignal(10);
    const { container } = render(() => (
      <MyChart>
        <XAxis dataKey="name" />
        <YAxis />
        <ReferenceLine y={y()} />
        <ReferenceDot x="B" y={y()} r={5} />
      </MyChart>
    ));
    flush();
    const line = attribute(container, ".recharts-reference-line-line", "y1");
    const dot = attribute(container, ".recharts-reference-dot-dot", "cy");

    setY(30);
    flush();
    expect(attribute(container, ".recharts-reference-line-line", "y1")).not.toBe(line);
    expect(attribute(container, ".recharts-reference-dot-dot", "cy")).not.toBe(dot);

    setY(1000);
    flush();
    expect(container.querySelector(".recharts-reference-line-line")).not.toBeInTheDocument();
    expect(container.querySelector(".recharts-reference-dot-dot")).not.toBeInTheDocument();
  });
});

describe("CartesianGrid fill objects", () => {
  it("draws a gradient definition for the background and for each stripe, and follows changes", () => {
    const definition = linearGradient({
      stops: [
        { offset: 0, color: "red" },
        { offset: 1, color: "blue" },
      ],
    });
    const [isGradient, setIsGradient] = createSignal(true);
    const fill = () => (isGradient() ? { color: "red", definition } : "red");
    const { container } = render(() => (
      <MyChart>
        <CartesianGrid fill={fill()} horizontalFill={[fill(), "lime"]} />
      </MyChart>
    ));
    flush();
    const grid = container.querySelector(".recharts-cartesian-grid");
    assertNotNull(grid);
    const ids = Array.from(grid.querySelectorAll("linearGradient"), (element) => element.id);
    expect(ids).toHaveLength(2);
    expect(attribute(container, ".recharts-cartesian-grid-bg", "fill")).toBe(`url(#${ids[0]})`);
    expect(attribute(container, ".recharts-cartesian-gridstripes-horizontal rect", "fill")).toBe(
      `url(#${ids[1]})`,
    );

    setIsGradient(false);
    flush();
    expect(grid.querySelectorAll("linearGradient")).toHaveLength(0);
    expect(attribute(container, ".recharts-cartesian-grid-bg", "fill")).toBe("red");
  });
});

describe("CartesianGrid while the chart is zoomed", () => {
  it("drops the lines outside of the plot area and clips the rest", () => {
    let store: RechartsStore | undefined;
    const StoreProbe = (): JSX.Element => {
      store = useAppStore();
      return null;
    };
    const { container } = render(() => (
      <MyChart>
        <CartesianGrid />
        <XAxis dataKey="name" />
        <YAxis />
        <StoreProbe />
      </MyChart>
    ));
    flush();
    assertNotNull(store);
    const grid = container.querySelector(".recharts-cartesian-grid");
    assertNotNull(grid);
    const count = () => grid.querySelectorAll(".recharts-cartesian-grid-vertical line").length;
    const before = count();
    expect(grid).not.toHaveAttribute("clip-path");

    store.actions.zoom.setAxisViewport({
      dimension: "x",
      viewport: { startRatio: 0.4, endRatio: 0.6 },
    });
    flush();
    expect(grid.getAttribute("clip-path")).toMatch(/^url\(#.+-clip\)$/);
    expect(count()).toBeLessThan(before);
  });
});

describe("Brush with controlled indexes", () => {
  it("keeps the selection of a drag while the controlled indexes do not change", () => {
    const onChange = vi.fn();
    const [endIndex, setEndIndex] = createSignal(3);
    const { container } = render(() => (
      <LineChart width={400} height={300} data={data}>
        <Line dataKey="value" isAnimationActive={false} dot />
        <Brush startIndex={0} endIndex={endIndex()} onChange={onChange} />
      </LineChart>
    ));
    flush();
    const dots = () => container.querySelectorAll(".recharts-line-dot").length;
    expect(dots()).toBe(4);
    const traveller = container.querySelector(".recharts-brush-traveller");
    assertNotNull(traveller);

    fireEvent.mouseDown(traveller, { clientX: 0 });
    flush();
    fireEvent.mouseMove(window, { clientX: 200 });
    flush();
    fireEvent.mouseUp(window);
    flush();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ endIndex: 3 }));
    expect(dots()).toBeLessThan(4);

    setEndIndex(1);
    flush();
    expect(dots()).toBe(2);
  });
});
