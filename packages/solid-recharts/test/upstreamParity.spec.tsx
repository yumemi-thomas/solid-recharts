// Not a recharts port: behaviors that upstream's own specs do not cover, with expectations
// captured from recharts 3.11.3 running in Chromium.
import { describe, expect, it, vi } from "vitest";
import { createSignal, flush } from "solid-js";
import { fireEvent, render } from "@solidjs/testing-library";
import { mockGetBoundingClientRect } from "./helper/mockGetBoundingClientRect";
import {
  Bar,
  BarChart,
  Brush,
  Funnel,
  FunnelChart,
  Legend,
  Line,
  LineChart,
  RechartsThemeProvider,
  XAxis,
  lightTheme,
  Pie,
  PieChart,
  PolarAngleAxis,
  Radar,
  RadarChart,
  Treemap,
  Tooltip,
} from "../src";

const tree = [
  {
    name: "a",
    children: [
      { name: "a1", value: 5 },
      { name: "a2", value: 3 },
    ],
  },
  { name: "b", children: [{ name: "b1", value: 4 }] },
];

describe("parity with recharts 3.11.3", () => {
  it("moves the travellers of a Brush with controlled indexes to the whole range when the data changes", () => {
    const make = (length: number, shift: number): Array<{ name: string; uv: number }> =>
      Array.from({ length }, (_unused, i) => ({ name: `P${i}`, uv: (i * 7 + shift) % 10 }));
    const [data, setData] = createSignal(make(10, 0));
    const { container } = render(() => (
      <LineChart width={400} height={200} data={data()}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Brush dataKey="name" startIndex={2} endIndex={5} />
      </LineChart>
    ));
    flush();
    const travellers = (): Array<string | null> =>
      [...container.querySelectorAll(".recharts-brush-traveller rect")].map((rect) =>
        rect.getAttribute("x"),
      );
    const linePoints = (): number | undefined =>
      container.querySelector(".recharts-line-curve")?.getAttribute("d")?.split("L").length;
    expect(travellers()).toEqual(["90.55555555555556", "218.88888888888889"]);
    expect(linePoints()).toBe(4);

    setData(make(10, 1));
    flush();
    expect(travellers()).toEqual(["5", "390"]);
    expect(container.querySelector(".recharts-brush-slide")?.getAttribute("width")).toBe("380");
    expect(linePoints()).toBe(4);

    setData(make(8, 2));
    flush();
    expect(travellers()).toEqual(["5", "390"]);
    expect(linePoints()).toBe(4);
  });

  it("passes a custom tick the tick as recharts computes it, without added fields", () => {
    // recharts 3.11.3 in Chromium, interval={0}: the payload has coordinate, index, offset and value only.
    const keys = new Set<string>();
    render(() => (
      <LineChart
        width={300}
        height={200}
        data={[
          { name: "A", uv: 1 },
          { name: "B", uv: 2 },
        ]}
      >
        <XAxis
          dataKey="name"
          interval={0}
          tick={(tickProps) => {
            keys.add(Object.keys(tickProps.payload).sort().join(","));
            return <g />;
          }}
        />
        <Line dataKey="uv" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    expect([...keys]).toEqual(["coordinate,index,offset,value"]);
  });

  it("starts a responsive chart at its numeric size, or its theme size, without ResizeObserver", () => {
    // recharts: ResponsiveDiv's initial size is the number in the merged style (RechartsWrapper.tsx:127-134).
    expect(typeof globalThis.ResizeObserver).toBe("undefined");
    const svgSize = (container: Element): Array<string | null | undefined> => {
      const svg = container.querySelector("svg.recharts-surface");
      return [svg?.getAttribute("width"), svg?.getAttribute("height")];
    };
    const fromProps = render(() => (
      <LineChart responsive width={400} height={300} data={[{ uv: 1 }, { uv: 2 }]}>
        <Line dataKey="uv" isAnimationActive={false} />
      </LineChart>
    ));
    const fromTheme = render(() => (
      <RechartsThemeProvider
        value={{ ...lightTheme, chart: { ...lightTheme.chart, width: "500px", height: "200px" } }}
      >
        <LineChart responsive data={[{ uv: 1 }, { uv: 2 }]}>
          <Line dataKey="uv" isAnimationActive={false} />
        </LineChart>
      </RechartsThemeProvider>
    ));
    flush();
    expect(svgSize(fromProps.container)).toEqual(["400", "300"]);
    expect(svgSize(fromTheme.container)).toEqual(["500", "200"]);
  });

  it("measures a style width given in px from the DOM, as recharts does with any string length", () => {
    // recharts' WrapperDiv reads a string width (also "600px") from the DOM (RechartsWrapper.tsx:176-183).
    mockGetBoundingClientRect({ width: 320, height: 200 });
    const { container } = render(() => (
      <LineChart
        data={[{ uv: 1 }, { uv: 2 }]}
        style={{ width: "600px", height: "200px", "max-width": "320px" }}
      >
        <Line dataKey="uv" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    expect(container.querySelector("svg.recharts-surface")?.getAttribute("width")).toBe("320");
  });

  it("draws a Bar with a custom zIndex again when it is shown after being hidden", () => {
    const [hide, setHide] = createSignal(false);
    const { container } = render(() => (
      <BarChart width={300} height={200} data={[{ a: 1 }, { a: 2 }]}>
        <Bar dataKey="a" zIndex={123} hide={hide()} isAnimationActive={false} />
      </BarChart>
    ));
    flush();
    const rectangles = (): number => container.querySelectorAll(".recharts-bar-rectangle").length;
    expect(rectangles()).toBe(2);
    setHide(true);
    flush();
    expect(rectangles()).toBe(0);
    expect(container.querySelector(".recharts-zIndex-layer_123")).not.toBeNull();
    setHide(false);
    flush();
    expect(rectangles()).toBe(2);
  });

  it("keeps the empty layer of a hidden Bar that has a custom zIndex", () => {
    const { container } = render(() => (
      <BarChart width={300} height={200} data={[{ uv: 1 }, { uv: 2 }]}>
        <Bar dataKey="uv" zIndex={250} hide isAnimationActive={false} />
      </BarChart>
    ));
    flush();
    const layer = container.querySelector(".recharts-zIndex-layer_250");
    expect(layer).not.toBeNull();
    expect(layer?.children).toHaveLength(0);
  });

  it("Treemap calls onClick twice for one click in the nest mode", () => {
    const names: unknown[] = [];
    const { container } = render(() => (
      <Treemap
        width={300}
        height={200}
        data={tree}
        dataKey="value"
        type="nest"
        isAnimationActive={false}
        onClick={(node) => names.push(node.name)}
      />
    ));
    const tile = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    expect(tile).not.toBeNull();
    if (tile != null) {
      fireEvent.click(tile);
    }
    expect(names).toEqual(["a", "a"]);
  });

  it("Funnel lets a data field win over the computed geometry", () => {
    const data = [
      { name: "A", value: 1, x: 7, height: 9 },
      { name: "B", value: 2 },
    ];
    const { container } = render(() => (
      <FunnelChart width={300} height={200}>
        <Funnel data={data} dataKey="value" isAnimationActive={false} />
      </FunnelChart>
    ));
    const paths = [...container.querySelectorAll("path.recharts-trapezoid")];
    expect(paths.map((path) => path.getAttribute("d"))).toEqual([
      "M 7,5L 152,5L 224.5,14L -65.5,14L 7,5 Z",
      "M 5,100L 295,100L 150,195L 150,195L 5,100 Z",
    ]);
  });

  it("Pie passes its class on to the sectors", () => {
    const { container } = render(() => (
      <PieChart width={300} height={200}>
        <Pie
          data={[{ value: 1 }, { value: 2 }]}
          dataKey="value"
          class="mine"
          label
          isAnimationActive={false}
        />
      </PieChart>
    ));
    expect([...container.querySelectorAll(".mine")].map((el) => el.getAttribute("class"))).toEqual([
      "recharts-layer recharts-pie mine",
      "recharts-sector mine",
      "recharts-sector mine",
    ]);
  });

  it("Radar passes its props to the enter and leave handlers, and to the legend", () => {
    const onEnter = vi.fn();
    const onLeave = vi.fn();
    const legendContent = vi.fn((_props: object) => null);
    const { container } = render(() => (
      <RadarChart
        width={300}
        height={300}
        data={[
          { s: "a", v: 1 },
          { s: "b", v: 2 },
          { s: "c", v: 3 },
        ]}
      >
        <PolarAngleAxis dataKey="s" />
        <Legend content={legendContent} />
        <Radar
          dataKey="v"
          name="R"
          isAnimationActive={false}
          onMouseEnter={onEnter}
          onMouseLeave={onLeave}
        />
      </RadarChart>
    ));
    flush();
    const polygon = container.querySelector(".recharts-radar-polygon path");
    expect(polygon).not.toBeNull();
    if (polygon != null) {
      fireEvent.mouseEnter(polygon);
      fireEvent.mouseLeave(polygon);
    }
    for (const handler of [onEnter, onLeave]) {
      expect(handler).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ dataKey: "v", name: "R", isRange: false }),
        expect.any(MouseEvent),
      );
      expect(handler.mock.calls[0]?.[0].points).toHaveLength(3);
    }
    expect(legendContent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: [expect.objectContaining({ payload: expect.objectContaining({ dataKey: "v" }) })],
      }),
    );
  });
});

it("preserves the original Date label of a time axis for tooltip content and formatters", () => {
  const start = new Date("2019-07-04T00:00:00Z");
  const end = new Date("2019-07-05T00:00:00Z");
  const data = [
    { x: start, y: 15 },
    { x: end, y: 22 },
  ];
  const [custom, setCustom] = createSignal(true);
  const labelFormatter = vi.fn((label: unknown) =>
    label instanceof Date ? label.toISOString() : "missing",
  );
  const { container } = render(() => (
    <LineChart width={400} height={300} data={data}>
      <XAxis dataKey="x" domain={[start.getTime(), end.getTime()]} scale="time" type="number" />
      <Line dataKey="y" isAnimationActive={false} />
      <Tooltip
        defaultIndex={0}
        labelFormatter={labelFormatter}
        content={custom() ? (p) => <span class="custom">{String(p.label)}</span> : undefined}
      />
    </LineChart>
  ));
  flush();
  expect.soft(container.querySelector(".custom")).toHaveTextContent(String(start));
  setCustom(false);
  flush();
  expect(container.querySelector(".recharts-tooltip-label")).toHaveTextContent(start.toISOString());
  expect(labelFormatter.mock.lastCall?.[0]).toBe(start);
});

it("refreshes custom synchronization when a hovered source changes method or replaces an equal Date", () => {
  mockGetBoundingClientRect({ width: 400, height: 300 });
  const start = new Date("2019-07-04T00:00:00Z");
  const end = new Date("2019-07-05T00:00:00Z");
  const rows = (x: Date) => [
    { x, y: 15 },
    { x: end, y: 22 },
  ];
  const [data, setData] = createSignal(rows(start));
  const [byValue, setByValue] = createSignal(false);
  const [group, setGroup] = createSignal<string | undefined>("dates");
  const received: unknown[] = [];
  let eventLabel: unknown;
  const { container } = render(() => (
    <>
      <LineChart
        width={400}
        height={300}
        data={data()}
        onMouseMove={(event) => {
          eventLabel = event.activeLabel;
        }}
        syncId={group()}
        syncMethod={byValue() ? "value" : "index"}
      >
        <XAxis dataKey="x" domain={[start.getTime(), end.getTime()]} scale="time" type="number" />
        <Line dataKey="y" isAnimationActive={false} />
        <Tooltip />
      </LineChart>
      <LineChart
        width={400}
        height={300}
        data={rows(start)}
        syncId="dates"
        syncMethod={(_, event) => {
          received.push(event.activeLabel);
          return 0;
        }}
      >
        <Line dataKey="y" isAnimationActive={false} />
        <Tooltip />
      </LineChart>
    </>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("missing wrapper");
  fireEvent.mouseMove(wrapper, { clientX: 30, clientY: 100 });
  vi.runOnlyPendingTimers();
  flush();
  expect(eventLabel).toBe(start);
  expect(received.at(-1)).toBe(start);
  received.length = 0;
  setByValue(true);
  flush();
  expect.soft(received).toEqual([start]);
  const replacement = new Date(start);
  received.length = 0;
  setData(rows(replacement));
  flush();
  expect(received.at(-1)).toBe(replacement);
  received.length = 0;
  const receiver = container.querySelectorAll(".recharts-tooltip-wrapper")[1];
  expect(receiver).toHaveStyle({ visibility: "visible" });
  setGroup("other");
  flush();
  expect(receiver).toHaveStyle({ visibility: "hidden" });
  setGroup(undefined);
  flush();
  expect(received).toHaveLength(0);
  setGroup("dates");
  flush();
  expect(received.at(-1)).toBe(replacement);
  expect(receiver).toHaveStyle({ visibility: "visible" });
});
