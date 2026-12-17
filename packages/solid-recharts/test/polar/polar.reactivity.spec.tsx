// Solid-only: the theme, the fill and the geometry can change at runtime, without a new render.
import { createSignal, flush, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, it } from "vitest";
import { render } from "@solidjs/testing-library";
import {
  Cell,
  LabelList,
  Legend,
  pattern,
  patterns,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  type RechartsFill,
  type RechartsTheme,
  RechartsThemeProvider,
} from "../../src";

const data = [
  { name: "A", value: 100 },
  { name: "B", value: 200 },
  { name: "C", value: 150 },
];

const attributes = (container: Element, selector: string, name: string): Array<string | null> =>
  Array.from(container.querySelectorAll(selector), (element) => element.getAttribute(name));

const stripes: RechartsFill = { color: "orange", definition: pattern(patterns.diagonal) };

describe("RadialBar reactivity", () => {
  const sector = "path.recharts-radial-bar-sector";
  const background = "path.recharts-radial-bar-background-sector";

  it("repaints the same sectors, backgrounds and legend icons when the theme changes", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>({
      graphicalItems: [{ fill: "red" }],
      barBackground: { fill: "silver" },
    });
    const ThemedChart = (): JSX.Element => (
      <RechartsThemeProvider value={theme()}>
        <RadialBarChart width={400} height={400} data={data}>
          <RadialBar dataKey="value" background isAnimationActive={false} />
          <Legend />
        </RadialBarChart>
      </RechartsThemeProvider>
    );
    const { container } = render(() => <ThemedChart />);
    flush();
    const sectors = Array.from(container.querySelectorAll(sector));
    const backgrounds = Array.from(container.querySelectorAll(background));
    expect(attributes(container, sector, "fill")).toEqual(["red", "red", "red"]);
    expect(attributes(container, background, "fill")).toEqual(["silver", "silver", "silver"]);

    setTheme({ graphicalItems: [{ fill: "blue" }], barBackground: { fill: "pink" } });
    flush();
    expect(attributes(container, sector, "fill")).toEqual(["blue", "blue", "blue"]);
    expect(attributes(container, background, "fill")).toEqual(["pink", "pink", "pink"]);
    expect(attributes(container, ".recharts-legend-icon", "fill")).toEqual([
      "blue",
      "blue",
      "blue",
    ]);
    expect(Array.from(container.querySelectorAll(sector))).toEqual(sectors);
    expect(container.querySelector(sector)).toBe(sectors[0]);
    expect(container.querySelector(background)).toBe(backgrounds[0]);

    setTheme(undefined);
    flush();
    expect(attributes(container, background, "fill")).toEqual(["#eee", "#eee", "#eee"]);
  });

  it("switches between a color and a fill object, and follows its cells", () => {
    const [fill, setFill] = createSignal<string | RechartsFill>("red");
    const [cellFill, setCellFill] = createSignal("green");
    const [withCells, setWithCells] = createSignal(false);
    const { container } = render(() => (
      <RadialBarChart width={400} height={400} data={data}>
        <RadialBar dataKey="value" id="bar" fill={fill()} isAnimationActive={false}>
          <Show when={withCells()}>
            <Cell fill={cellFill()} />
          </Show>
          <LabelList dataKey="name" />
        </RadialBar>
      </RadialBarChart>
    ));
    flush();
    expect(attributes(container, sector, "fill")).toEqual(["red", "red", "red"]);
    expect(container.querySelector("pattern")).toBeNull();

    setFill(stripes);
    flush();
    expect(attributes(container, sector, "fill")[0]).toMatch(/^url\(#/);
    expect(container.querySelectorAll("pattern")).toHaveLength(1);

    setFill("red");
    setWithCells(true);
    flush();
    expect(attributes(container, sector, "fill")).toEqual(["green", "red", "red"]);
    expect(container.querySelector("pattern")).toBeNull();

    setCellFill("navy");
    flush();
    expect(attributes(container, sector, "fill")).toEqual(["navy", "red", "red"]);
  });
});

describe("Radar reactivity", () => {
  const polygon = "path.recharts-polygon";

  it("repaints the polygon and the dots when the theme or the fill changes", () => {
    const [theme, setTheme] = createSignal<RechartsTheme>({
      graphicalItems: [{ fill: "red", stroke: "maroon" }],
    });
    const [fill, setFill] = createSignal<string | RechartsFill | undefined>(undefined);
    const ThemedChart = (): JSX.Element => (
      <RechartsThemeProvider value={theme()}>
        <RadarChart width={400} height={400} data={data}>
          <Radar dataKey="value" fill={fill()} dot isAnimationActive={false} />
        </RadarChart>
      </RechartsThemeProvider>
    );
    const { container } = render(() => <ThemedChart />);
    flush();
    expect(attributes(container, polygon, "fill")).toEqual(["red"]);
    expect(attributes(container, ".recharts-radar-dot", "fill")[0]).toBe("maroon");

    setTheme({ graphicalItems: [{ fill: "blue", stroke: "navy" }] });
    flush();
    expect(attributes(container, polygon, "fill")).toEqual(["blue"]);
    expect(attributes(container, polygon, "stroke")).toEqual(["navy"]);
    expect(attributes(container, ".recharts-radar-dot", "fill")[0]).toBe("navy");

    setFill(stripes);
    flush();
    expect(attributes(container, polygon, "fill")[0]).toMatch(/^url\(#/);
    expect(container.querySelectorAll("pattern")).toHaveLength(1);
    expect(attributes(container, ".recharts-radar-dot", "fill")[0]).toBe("orange");
  });

  it("follows stroke and connectNulls in a range radar", () => {
    const rangeData = [
      { name: "A", range: [20, 80] },
      { name: "B", range: [30, 60] },
      { name: "C", range: null },
      { name: "D", range: [40, 70] },
    ];
    const [stroke, setStroke] = createSignal<string>("red");
    const [connectNulls, setConnectNulls] = createSignal(false);
    const { container } = render(() => (
      <RadarChart width={400} height={400} data={rangeData}>
        <Radar
          dataKey="range"
          stroke={stroke()}
          connectNulls={connectNulls()}
          isAnimationActive={false}
        />
      </RadarChart>
    ));
    flush();
    const paths = (): Array<string | null> => attributes(container, ".recharts-polygon path", "d");
    expect(paths()).toHaveLength(3);
    const before = paths()[0];

    setConnectNulls(true);
    flush();
    expect(paths()[0]).not.toBe(before);

    setStroke("none");
    flush();
    expect(paths()).toHaveLength(1);
  });
});

describe("polar grid and axes reactivity", () => {
  it("follows the theme, and the props win over it", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>(undefined);
    const [stroke, setStroke] = createSignal<string | undefined>(undefined);
    const ThemedChart = (): JSX.Element => (
      <RechartsThemeProvider value={theme()}>
        <RadarChart width={400} height={400} data={data}>
          <PolarGrid stroke={stroke()} />
          <PolarAngleAxis dataKey="name" stroke={stroke()} />
          <PolarRadiusAxis stroke={stroke()} />
          <Radar dataKey="value" isAnimationActive={false} />
        </RadarChart>
      </RechartsThemeProvider>
    );
    const { container } = render(() => <ThemedChart />);
    flush();
    const strokes = (): Array<string | null> =>
      [
        ".recharts-polar-grid-concentric-polygon",
        ".recharts-polar-grid-angle line",
        ".recharts-polar-angle-axis-line",
        ".recharts-polar-angle-axis-tick-line",
        ".recharts-polar-radius-axis-line",
      ].map((selector) => attributes(container, selector, "stroke")[0] ?? null);
    const ring = container.querySelector(".recharts-polar-grid-concentric-polygon");
    expect(strokes()).toEqual(["#ccc", "#ccc", null, null, "#ccc"]);

    setTheme({ graphicalItems: [], grid: { stroke: "teal" }, axis: { stroke: "gold" } });
    flush();
    expect(strokes()).toEqual(["teal", "teal", "gold", "gold", "gold"]);
    expect(attributes(container, ".recharts-polar-radius-axis-tick-value", "fill")[0]).toBe("gold");

    setStroke("black");
    flush();
    expect(strokes()).toEqual(["black", "black", "black", "black", "black"]);
    expect(container.querySelector(".recharts-polar-grid-concentric-polygon")).toBe(ring);
  });

  it("follows the fill and the percentage radii of the grid", () => {
    const [fill, setFill] = createSignal<string | RechartsFill>("red");
    const [radius, setRadius] = createSignal<ReadonlyArray<number | `${number}%`>>(["50%"]);
    const { container } = render(() => (
      <RadarChart width={400} height={400} outerRadius={100} data={data}>
        <PolarGrid gridType="circle" fill={fill()} polarRadius={radius()} />
        <Radar dataKey="value" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();
    const circle = ".recharts-polar-grid-concentric-circle";
    expect(attributes(container, circle, "r")).toEqual(["50", "50"]);
    expect(attributes(container, circle, "fill")).toEqual(["red", "none"]);

    setRadius(["25%", 80]);
    setFill(stripes);
    flush();
    expect(attributes(container, circle, "r")).toEqual(["80", "25", "80"]);
    expect(attributes(container, circle, "fill")[0]).toMatch(/^url\(#/);
    expect(container.querySelectorAll("pattern")).toHaveLength(1);
  });
});
