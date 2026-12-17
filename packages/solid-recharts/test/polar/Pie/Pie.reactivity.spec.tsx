// Solid-only: the theme, the fill and the label props can change at runtime, without a new render.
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
  Pie,
  PieChart,
  type RechartsFill,
  type RechartsTheme,
  RechartsThemeProvider,
} from "../../../src";

const data = [
  { name: "A", value: 100 },
  { name: "B", value: 200 },
];

const attributes = (container: Element, selector: string, name: string): Array<string | null> =>
  Array.from(container.querySelectorAll(selector), (element) => element.getAttribute(name));

const sectorSelector = ".recharts-pie-sector path.recharts-sector";

describe("Pie reactivity", () => {
  it("repaints the same sectors, labels and legend icons when the theme changes", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>({
      graphicalItems: [{ fill: "red", label: { style: { fill: "pink" } } }, { fill: "green" }],
    });
    const ThemedChart = (): JSX.Element => (
      <RechartsThemeProvider value={theme()}>
        <PieChart width={400} height={400}>
          <Pie data={data} dataKey="value" label isAnimationActive={false} />
          <Legend />
        </PieChart>
      </RechartsThemeProvider>
    );
    const { container } = render(() => <ThemedChart />);
    flush();
    const sectors = Array.from(container.querySelectorAll(sectorSelector));
    expect(attributes(container, sectorSelector, "fill")).toEqual(["red", "green"]);
    expect(attributes(container, ".recharts-pie-label-text", "fill")).toEqual(["pink", "green"]);
    expect(attributes(container, ".recharts-legend-icon", "fill")).toEqual(["red", "green"]);

    setTheme({ graphicalItems: [{ fill: "blue", stroke: "navy" }] });
    flush();
    expect(attributes(container, sectorSelector, "fill")).toEqual(["blue", "blue"]);
    expect(attributes(container, sectorSelector, "stroke")).toEqual(["navy", "navy"]);
    expect(attributes(container, ".recharts-pie-label-text", "fill")).toEqual(["blue", "blue"]);
    expect(attributes(container, ".recharts-legend-icon", "fill")).toEqual(["blue", "blue"]);
    expect(Array.from(container.querySelectorAll(sectorSelector))).toEqual(sectors);
    expect(container.querySelector(sectorSelector)).toBe(sectors[0]);

    setTheme(undefined);
    flush();
    expect(attributes(container, sectorSelector, "fill")).toEqual(["#808080", "#808080"]);
    expect(attributes(container, sectorSelector, "stroke")).toEqual(["#fff", "#fff"]);
  });

  it("switches between a color and a fill object", () => {
    const stars: RechartsFill = { color: "gold", definition: pattern(patterns.star) };
    const [fill, setFill] = createSignal<string | RechartsFill>("red");
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie id="my-pie" data={data} dataKey="value" fill={fill()} isAnimationActive={false} />
      </PieChart>
    ));
    flush();
    expect(attributes(container, sectorSelector, "fill")).toEqual(["red", "red"]);
    expect(container.querySelector("defs pattern")).toBeNull();

    setFill(stars);
    flush();
    expect(attributes(container, sectorSelector, "fill")).toEqual([
      "url(#my-pie-fill-0)",
      "url(#my-pie-fill-1)",
    ]);
    expect(attributes(container, "#my-pie-fill-1 rect", "fill")).toEqual(["gold"]);

    setFill("blue");
    flush();
    expect(attributes(container, sectorSelector, "fill")).toEqual(["blue", "blue"]);
    expect(container.querySelector("#my-pie-fill-0")).toBeNull();
  });

  it("follows the presentation props of the Pie and of its Cells", () => {
    const [opacity, setOpacity] = createSignal(0.5);
    const [cellFill, setCellFill] = createSignal("red");
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data} dataKey="value" fillOpacity={opacity()} isAnimationActive={false}>
          <Cell fill={cellFill()} />
        </Pie>
      </PieChart>
    ));
    flush();
    expect(attributes(container, sectorSelector, "fill-opacity")).toEqual(["0.5", "0.5"]);
    expect(attributes(container, sectorSelector, "fill")).toEqual(["red", "#808080"]);

    setOpacity(0.9);
    setCellFill("blue");
    flush();
    expect(attributes(container, sectorSelector, "fill-opacity")).toEqual(["0.9", "0.9"]);
    expect(attributes(container, sectorSelector, "fill")).toEqual(["blue", "#808080"]);
  });

  it("updates the labels when the label prop changes its form", () => {
    const [position, setPosition] = createSignal<"inside" | undefined>(undefined);
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie
          data={data}
          dataKey="value"
          label={position() == null ? { fill: "red" } : { position: position(), fill: "blue" }}
          isAnimationActive={false}
        />
      </PieChart>
    ));
    flush();
    expect(attributes(container, ".recharts-pie-label-text", "fill")).toEqual(["red", "red"]);
    expect(container.querySelector(".recharts-label-list")).toBeNull();

    setPosition("inside");
    flush();
    flush();
    expect(container.querySelector(".recharts-pie-label-text")).toBeNull();
    expect(attributes(container, ".recharts-label-list text", "fill")).toEqual(["blue", "blue"]);
  });

  it("keeps a LabelList that appears later up to date with the data", () => {
    const [isVisible, setVisible] = createSignal(false);
    const [current, setCurrent] = createSignal(data);
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={current()} dataKey="value" isAnimationActive={false}>
          <Show when={isVisible()}>
            <LabelList position="inside" />
          </Show>
        </Pie>
      </PieChart>
    ));
    flush();
    setVisible(true);
    flush();
    flush();
    const texts = () =>
      Array.from(container.querySelectorAll(".recharts-label-list text"), (t) => t.textContent);
    expect(texts()).toEqual(["100", "200"]);

    setCurrent([{ name: "A", value: 300 }]);
    flush();
    expect(texts()).toEqual(["300"]);
  });
});
