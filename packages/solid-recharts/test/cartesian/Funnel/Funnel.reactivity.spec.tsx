// Solid-specific: Funnel does not run again when its props or the theme change, so every read must be tracked.
import { createSignal, flush } from "solid-js";
import { fireEvent } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import {
  Funnel,
  FunnelChart,
  type FunnelProps,
  LabelList,
  Legend,
  type RechartsFill,
  type RechartsTheme,
  RechartsThemeProvider,
  Tooltip,
  pattern,
  patterns,
} from "../../../src";
import { rechartsTestRender } from "../../helper/rechartsTestRender";
import { assertNotNull } from "../../helper/assertNotNull";

const data = [
  { name: "a", value: 300 },
  { name: "b", value: 200 },
];
const dots: RechartsFill = { color: "blue", definition: pattern(patterns.dots) };

function getPaths(container: Element): ReadonlyArray<Element> {
  return Array.from(container.querySelectorAll(".recharts-trapezoid"));
}

function getAttributes(container: Element, name: string): ReadonlyArray<string | null> {
  return getPaths(container).map((path) => path.getAttribute(name));
}

// Unlike the value of a plain Solid context, the value of this provider can change.
const Themed = RechartsThemeProvider;

describe("Funnel updates at runtime", () => {
  it("follows a theme that changes, in the trapezoids, the legend, and the labels", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>({
      graphicalItems: [
        { fill: "purple", stroke: "indigo", label: { style: { fill: "red" } } },
        { fill: "teal", active: { fill: "white" } },
      ],
    });
    const { container } = rechartsTestRender(() => (
      <Themed value={theme()}>
        <FunnelChart width={400} height={400}>
          <Funnel data={data} dataKey="value" id="f" activeShape isAnimationActive={false}>
            <LabelList position="right" />
          </Funnel>
          <Tooltip defaultIndex={1} />
          <Legend itemSorter={null} />
        </FunnelChart>
      </Themed>
    ));
    const label = () => container.querySelector(".recharts-label-list text");
    const getLegendFills = () =>
      Array.from(container.querySelectorAll(".recharts-legend-icon"), (icon) =>
        icon.getAttribute("fill"),
      );

    expect(getAttributes(container, "fill")).toEqual(["purple", "white"]);
    expect(getLegendFills()).toEqual(["purple", "teal"]);
    expect(label()).toHaveAttribute("fill", "red");

    setTheme({ graphicalItems: [{ fill: dots, label: { style: { fill: "green" } } }] });
    flush();

    expect(getAttributes(container, "fill")).toEqual(["url(#f-fill-0)", "url(#f-fill-1)"]);
    expect(getAttributes(container, "stroke")).toEqual([null, null]);
    expect(label()).toHaveAttribute("fill", "green");

    setTheme(undefined);
    flush();

    expect(getAttributes(container, "fill")).toEqual(["#808080", "#808080"]);
    expect(getAttributes(container, "stroke")).toEqual(["#fff", "#fff"]);
    expect(getLegendFills()).toEqual(["#808080", "#808080"]);
  });

  it("follows a fill that changes, and a Funnel that hides, in the chart and in the legend", () => {
    const [fill, setFill] = createSignal<FunnelProps["fill"]>("gold");
    const [hide, setHide] = createSignal(false);
    const { container } = rechartsTestRender(() => (
      <FunnelChart width={400} height={400}>
        <Funnel
          data={data}
          dataKey="value"
          id="f"
          fill={fill()}
          hide={hide()}
          isAnimationActive={false}
        >
          <LabelList />
        </Funnel>
        <Legend />
      </FunnelChart>
    ));
    expect(getAttributes(container, "fill")).toEqual(["gold", "gold"]);

    setFill(dots);
    flush();
    expect(getAttributes(container, "fill")).toEqual(["url(#f-fill-0)", "url(#f-fill-1)"]);
    expect(container.querySelectorAll(".recharts-legend-item pattern")).toHaveLength(2);

    setHide(true);
    flush();
    expect(getPaths(container)).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-legend-item")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-label-list text")).toHaveLength(0);

    setHide(false);
    flush();
    expect(getPaths(container)).toHaveLength(2);
    expect(container.querySelectorAll(".recharts-legend-item")).toHaveLength(2);
  });

  it("calls an event handler that is added later, with the new data", () => {
    const onMouseMove = vi.fn();
    const [handler, setHandler] = createSignal<FunnelProps["onMouseMove"]>(undefined);
    const [funnelData, setFunnelData] = createSignal(data);
    const { container } = rechartsTestRender(() => (
      <FunnelChart width={400} height={400}>
        <Funnel
          data={funnelData()}
          dataKey="value"
          onMouseMove={handler()}
          isAnimationActive={false}
        />
      </FunnelChart>
    ));
    setHandler(() => onMouseMove);
    setFunnelData([
      { name: "c", value: 500 },
      { name: "d", value: 200 },
    ]);
    flush();

    const [path] = getPaths(container);
    assertNotNull(path);
    fireEvent.mouseMove(path);
    expect(onMouseMove).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "c", val: 500 }),
      0,
      expect.any(Object),
    );
  });
});
