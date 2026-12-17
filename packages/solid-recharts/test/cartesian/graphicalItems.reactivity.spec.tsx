// Solid-native: props and themes that change at runtime must reach the rendered Line, Area, Scatter and ErrorBar.
import { describe, expect, it } from "vitest";
import { createSignal, flush, Show } from "solid-js";
import {
  Area,
  AreaChart,
  ErrorBar,
  Legend,
  Line,
  LineChart,
  pattern,
  patterns,
  RechartsFill,
  RechartsTheme,
  RechartsThemeProvider,
  Scatter,
  ScatterChart,
  ScatterShapeProps,
  Tooltip,
  XAxis,
  YAxis,
} from "../../src";
import { render } from "@solidjs/testing-library";
import { assertNotNull } from "../helper/assertNotNull";

const data = [
  { x: 1, uv: 10, err: 2 },
  { x: 2, uv: 20, err: 3 },
  { x: 3, uv: 15, err: 4 },
];

const redTheme: RechartsTheme = {
  graphicalItems: [{ fill: "red", stroke: "darkred", active: { fill: "pink" } }],
  errorBar: { stroke: "red" },
};
const blueTheme: RechartsTheme = {
  graphicalItems: [{ fill: "blue", stroke: "darkblue", active: { fill: "cyan" } }],
  errorBar: { stroke: "blue" },
};

// Unlike the value of a plain Solid context, the value of this provider can change.
const Themed = RechartsThemeProvider;

function attributes(container: Element, selector: string, name: string) {
  return Array.from(container.querySelectorAll(selector)).map((el) => el.getAttribute(name));
}

describe("Line", () => {
  it("follows a theme that changes, appears and disappears", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>(redTheme);
    const { container } = render(() => (
      <Themed value={theme()}>
        <LineChart width={400} height={300} data={data}>
          <Line dataKey="uv" isAnimationActive={false}>
            <ErrorBar dataKey="err" isAnimationActive={false} />
          </Line>
          <Tooltip defaultIndex={1} />
        </LineChart>
      </Themed>
    ));
    const read = () => ({
      line: attributes(container, ".recharts-line-curve", "stroke"),
      dots: attributes(container, ".recharts-line-dot", "fill"),
      activeDot: attributes(container, ".recharts-active-dot circle", "fill"),
      errorBar: attributes(container, ".recharts-errorBar", "stroke"),
    });
    expect(read()).toEqual({
      line: ["darkred"],
      dots: ["darkred", "darkred", "darkred"],
      activeDot: ["pink"],
      errorBar: ["red", "red", "red"],
    });

    setTheme(blueTheme);
    flush();
    expect(read()).toEqual({
      line: ["darkblue"],
      dots: ["darkblue", "darkblue", "darkblue"],
      activeDot: ["cyan"],
      errorBar: ["blue", "blue", "blue"],
    });

    setTheme(undefined);
    flush();
    expect(read()).toEqual({
      line: ["#3182bd"],
      dots: ["#fff", "#fff", "#fff"],
      activeDot: ["#3182bd"],
      errorBar: ["black", "black", "black"],
    });
  });

  it("follows stroke, dot, dataKey and hide", () => {
    const [stroke, setStroke] = createSignal<string | undefined>("green");
    const [dot, setDot] = createSignal<"star" | boolean>("star");
    const [dataKey, setDataKey] = createSignal("uv");
    const [hide, setHide] = createSignal(false);
    const { container } = render(() => (
      <LineChart width={400} height={300} data={data}>
        <Line
          dataKey={dataKey()}
          stroke={stroke()}
          dot={dot()}
          hide={hide()}
          isAnimationActive={false}
        >
          <ErrorBar dataKey="err" isAnimationActive={false} />
        </Line>
      </LineChart>
    ));
    const getPath = () => container.querySelector(".recharts-line-curve")?.getAttribute("d");
    expect(attributes(container, "path.recharts-line-dot", "stroke")).toEqual(
      Array(3).fill("green"),
    );
    const firstPath = getPath();

    setStroke("orange");
    flush();
    expect(attributes(container, ".recharts-line-curve", "stroke")).toEqual(["orange"]);
    expect(attributes(container, "path.recharts-line-dot", "stroke")).toEqual(
      Array(3).fill("orange"),
    );

    setDot(false);
    setDataKey("err");
    flush();
    expect(container.querySelector(".recharts-line-dot")).toBeNull();
    expect(getPath()).not.toBe(firstPath);

    setHide(true);
    flush();
    expect(container.querySelector(".recharts-line-curve")).toBeNull();
    expect(container.querySelector(".recharts-errorBar")).toBeNull();

    setHide(false);
    flush();
    expect(container.querySelector(".recharts-line-curve")).not.toBeNull();
    expect(container.querySelectorAll(".recharts-errorBar")).toHaveLength(3);
  });
});

describe("Area", () => {
  it("follows the theme, and switches between a color and a fill object", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>(redTheme);
    const [fill, setFill] = createSignal<string | RechartsFill | undefined>(undefined);
    const { container } = render(() => (
      <Themed value={theme()}>
        <AreaChart width={400} height={300} data={data}>
          <Area dataKey="uv" id="a" fill={fill()} dot isAnimationActive={false} />
          <Legend />
        </AreaChart>
      </Themed>
    ));
    const areaFill = () => attributes(container, ".recharts-area-area", "fill");
    expect(areaFill()).toEqual(["red"]);

    setTheme(blueTheme);
    flush();
    expect(areaFill()).toEqual(["blue"]);
    expect(attributes(container, ".recharts-area-dot", "fill")).toEqual(Array(3).fill("darkblue"));

    setFill({ definition: pattern(patterns.dots) });
    flush();
    expect(areaFill()).toEqual(["url(#a-fill)"]);
    expect(attributes(container, "pattern#a-fill rect", "fill")[0]).toBe("blue");

    setTheme(redTheme);
    flush();
    expect(attributes(container, "pattern#a-fill rect", "fill")[0]).toBe("red");

    setFill("gold");
    flush();
    expect(areaFill()).toEqual(["gold"]);
    expect(container.querySelector("#a-fill")).toBeNull();
  });
});

describe("Scatter", () => {
  it("follows the theme, shape and activeShape without mounting the points again", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>(redTheme);
    const [fill, setFill] = createSignal<string | undefined>(undefined);
    const [shape, setShape] = createSignal<"circle" | "diamond">("circle");
    const { container } = render(() => (
      <Themed value={theme()}>
        <ScatterChart width={400} height={300}>
          <XAxis dataKey="x" type="number" />
          <YAxis dataKey="uv" type="number" />
          <Scatter
            data={data}
            fill={fill()}
            shape={shape()}
            activeShape={{ stroke: "lime" }}
            isAnimationActive={false}
          />
          <Tooltip defaultIndex={1} />
        </ScatterChart>
      </Themed>
    ));
    const fills = () => attributes(container, ".recharts-scatter-symbol path", "fill");
    const first = container.querySelector(".recharts-scatter-symbol path");
    assertNotNull(first);
    expect(fills()).toEqual(["red", "red", "red"]);
    expect(attributes(container, ".recharts-active-shape path", "stroke")).toEqual(["lime"]);

    setTheme(blueTheme);
    flush();
    expect(fills()).toEqual(["blue", "blue", "blue"]);

    const circle = first.getAttribute("d");
    setShape("diamond");
    setFill("gold");
    flush();
    expect(fills()).toEqual(["gold", "gold", "gold"]);
    expect(container.querySelector(".recharts-scatter-symbol path")?.getAttribute("d")).not.toBe(
      circle,
    );
  });

  it("gives the data entry to a custom shape, without its id", () => {
    const received: Array<ScatterShapeProps & { flavor?: unknown; id?: unknown }> = [];
    render(() => (
      <ScatterChart width={400} height={300}>
        <XAxis dataKey="x" type="number" />
        <YAxis dataKey="uv" type="number" />
        <Scatter
          data={[{ x: 1, uv: 2, id: "my-id", flavor: "vanilla" }]}
          isAnimationActive={false}
          shape={(props) => {
            received.push(props);
            return <circle />;
          }}
        />
      </ScatterChart>
    ));
    expect(received.at(-1)).toMatchObject({ flavor: "vanilla", isActive: false, index: 0 });
    expect(received.at(-1)?.id).toBeUndefined();
  });

  it("draws and removes an ErrorBar that is toggled, next to the points", () => {
    const [withErrorBar, setWithErrorBar] = createSignal(false);
    const { container } = render(() => (
      <ScatterChart width={400} height={300}>
        <XAxis dataKey="x" type="number" />
        <YAxis dataKey="uv" type="number" domain={[0, 30]} />
        <Scatter data={data} isAnimationActive={false}>
          <Show when={withErrorBar()}>
            <ErrorBar dataKey="err" isAnimationActive={false} />
          </Show>
        </Scatter>
      </ScatterChart>
    ));
    setWithErrorBar(true);
    flush();
    expect(container.querySelectorAll(".recharts-errorBar")).toHaveLength(3);
    expect(container.querySelectorAll(".recharts-errorBars")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-scatter-symbol")).toHaveLength(3);

    setWithErrorBar(false);
    flush();
    expect(container.querySelectorAll(".recharts-errorBar")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-scatter-symbol")).toHaveLength(3);
  });
});
