// Solid-specific: Bar does not run again when its props or the theme change, so every read must be tracked.
import { createSignal, flush } from "solid-js";
import { fireEvent } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import {
  Bar,
  BarChart,
  BarStack,
  LabelList,
  Legend,
  type BarProps,
  type RechartsFill,
  type RechartsTheme,
  RechartsThemeProvider,
  pattern,
  patterns,
} from "../../../src";
import { rechartsTestRender } from "../../helper/rechartsTestRender";
import { getAllBarPaths } from "../../helper/expectBars";
import { assertNotNull } from "../../helper/assertNotNull";

const data = [
  { name: "a", uv: 1 },
  { name: "b", uv: 2 },
];
const dots: RechartsFill = { color: "blue", definition: pattern(patterns.dots) };

function getFirstBar(container: Element): Element {
  const [bar] = getAllBarPaths(container);
  assertNotNull(bar);
  return bar;
}

// Unlike the value of a plain Solid context, the value of this provider can change.
const Themed = RechartsThemeProvider;

describe("Bar updates at runtime", () => {
  it("follows a theme that changes, in the bars, the background, the legend, and the labels", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>({
      graphicalItems: [{ fill: "purple", stroke: "indigo", label: { style: { fill: "red" } } }],
      barBackground: { fill: "teal" },
    });
    const { container } = rechartsTestRender(() => (
      <Themed value={theme()}>
        <BarChart width={400} height={400} data={data}>
          <Bar dataKey="uv" background isAnimationActive={false}>
            <LabelList />
          </Bar>
          <Legend />
        </BarChart>
      </Themed>
    ));
    const background = () => container.querySelector(".recharts-bar-background-rectangle");
    const label = () => container.querySelector(".recharts-label-list text");
    const legendIcon = () => container.querySelector(".recharts-legend-icon");

    expect(getFirstBar(container)).toHaveAttribute("fill", "purple");
    expect(background()).toHaveAttribute("fill", "teal");
    expect(label()).toHaveAttribute("fill", "red");

    setTheme({
      graphicalItems: [{ fill: dots, strokeWidth: 3, label: { style: { fill: "green" } } }],
      barBackground: { fill: "olive" },
    });
    flush();

    const bar = getFirstBar(container);
    expect(bar.getAttribute("fill")).toMatch(/^url\(#recharts-bar-.+-fill\)$/);
    expect(bar).not.toHaveAttribute("stroke");
    expect(bar).toHaveAttribute("stroke-width", "3");
    expect(background()).toHaveAttribute("fill", "olive");
    expect(label()).toHaveAttribute("fill", "green");
    expect(legendIcon()?.getAttribute("fill")).toMatch(/^url\(#/);

    setTheme(undefined);
    flush();

    expect(getFirstBar(container)).not.toHaveAttribute("fill");
    expect(getFirstBar(container)).not.toHaveAttribute("stroke-width");
    expect(background()).toHaveAttribute("fill", "#eee");
    expect(container.querySelector(".recharts-bar pattern")).not.toBeInTheDocument();
  });

  it("follows a fill that changes between a color and a fill object, without replacing the bars", () => {
    const [fill, setFill] = createSignal<BarProps["fill"]>("gold");
    const { container } = rechartsTestRender(() => (
      <BarChart width={400} height={400} data={data}>
        <Bar id="my-bar" dataKey="uv" fill={fill()} isAnimationActive={false} />
      </BarChart>
    ));
    const bar = getFirstBar(container);
    expect(bar).toHaveAttribute("fill", "gold");

    setFill(dots);
    flush();
    expect(bar).toHaveAttribute("fill", "url(#my-bar-fill)");
    expect(container.querySelector("pattern#my-bar-fill rect")).toHaveAttribute("fill", "blue");

    setFill("lime");
    flush();
    expect(bar).toHaveAttribute("fill", "lime");
    expect(container.querySelector("#my-bar-fill")).not.toBeInTheDocument();
    expect(getFirstBar(container)).toBe(bar);
  });

  it("passes the new entry to the handlers when the data changes", () => {
    const [chartData, setChartData] = createSignal(data);
    const onClick = vi.fn();
    const { container } = rechartsTestRender(() => (
      <BarChart width={400} height={400} data={chartData()}>
        <Bar dataKey="uv" onClick={onClick} isAnimationActive={false} />
      </BarChart>
    ));
    const nextData = [
      { name: "a", uv: 3 },
      { name: "b", uv: 2 },
    ];
    setChartData(nextData);
    flush();

    fireEvent.click(getFirstBar(container));
    expect(onClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payload: nextData[0], value: 3 }),
      0,
      expect.any(Object),
    );
  });

  it("calls an event handler that is added later", () => {
    const onMouseMove = vi.fn();
    const [handler, setHandler] = createSignal<BarProps["onMouseMove"]>(undefined);
    const { container } = rechartsTestRender(() => (
      <BarChart width={400} height={400} data={data}>
        <Bar dataKey="uv" onMouseMove={handler()} background isAnimationActive={false} />
      </BarChart>
    ));
    setHandler(() => onMouseMove);
    flush();

    fireEvent.mouseMove(getFirstBar(container));
    expect(onMouseMove).toHaveBeenCalledTimes(1);
    const background = container.querySelector(".recharts-bar-background-rectangle");
    assertNotNull(background);
    fireEvent.mouseMove(background);
    expect(onMouseMove).toHaveBeenCalledTimes(2);
  });

  it("grows the clip path of the BarStack when the strokeWidth of a Bar changes", () => {
    const [strokeWidth, setStrokeWidth] = createSignal<number | undefined>(undefined);
    const { container } = rechartsTestRender(() => (
      <BarChart width={400} height={400} data={data}>
        <BarStack stackId="s" radius={8}>
          <Bar dataKey="uv" strokeWidth={strokeWidth()} isAnimationActive={false} />
        </BarStack>
      </BarChart>
    ));
    const getClipWidth = () => {
      const clip = container.querySelector(
        '[id^="recharts-bar-stack-clip-path"] path.recharts-rectangle',
      );
      assertNotNull(clip);
      return Number(clip.getAttribute("width"));
    };
    const initialWidth = getClipWidth();

    setStrokeWidth(6);
    flush();

    expect(getClipWidth()).toBeCloseTo(initialWidth + 6, 4);
  });
});
