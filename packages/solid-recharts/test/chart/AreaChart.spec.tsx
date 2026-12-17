// Port of recharts 3.8.1 test/chart/AreaChart.spec.tsx (commit 7a23854).
//
// Tier A (byte-identical DOM assertions): simple monotone path, single-dot, no-path
// on a non-matching dataKey, stacked (4 paths), vertical chart path, dots+labels,
// empty data, stacked-null-as-0 (connectNulls), plus the layout-context cases
// (viewBox / clipPathId / width / height). Geometry mirrors the reference setup
// exactly (mockGetBoundingClientRect 100x100, width=100 height=50, monotone curve).
//
// Solid deviations: `render(() => …)` + `flush()` (the area registers via an effect
// and its points compute from the microtask-batched store); `createEffect(compute,
// effect)` for context spies. Any reactive-graph diagnostic fired during the test
// fails it via the global guard in test/setup.ts.
import { beforeEach, describe, expect, it, test, vi } from "vitest";
import { createEffect, flush } from "solid-js";
import { fireEvent, render } from "@solidjs/testing-library";
import { AreaChart, Area, Brush, Tooltip, XAxis, YAxis } from "../../src";
import type { AreaProps } from "../../src";
import { useAppSelector } from "../../src/state/hooks";
import { selectArea } from "../../src/state/selectors/areaSelectors";
import { selectTicksOfAxis } from "../../src/state/selectors/axisSelectors";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { expectLastCalledWith } from "../helper/expectLastCalledWith";
import { rechartsTestRender } from "../helper/rechartsTestRender";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";
import { expectAreaCurve } from "../helper/expectAreaCurve";
import { useChartHeight, useChartWidth, useViewBox } from "../../src/context/chartLayoutContext";
import { useClipPathId } from "../../src/container/ClipPathProvider";
import { PageData, pageData, rangeData } from "../_data";
import { assertNotNull } from "../helper/assertNotNull";

const data = [
  { name: "Page A", uv: 400, pv: 2400, amt: 2400 },
  { name: "Page B", uv: 300, pv: 4567, amt: 2400 },
  { name: "Page C", uv: 300, pv: 1398, amt: 2400 },
  { name: "Page D", uv: 200, pv: 9800, amt: 2400 },
  { name: "Page E", uv: 278, pv: 3908, amt: 2400 },
  { name: "Page F", uv: 189, pv: 4800, amt: 2400 },
];

describe("<AreaChart />", () => {
  beforeEach(() => {
    mockGetBoundingClientRect({ width: 100, height: 100 });
  });

  test("Renders 2 path in simple AreaChart", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={data}>
        <Area
          type="monotone"
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-area")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-area-curve")).toHaveLength(1);

    expectAreaCurve(container, [
      {
        d: "M5,5C11,10,17,15,23,15C29,15,35,15,41,15C47,15,53,25,59,25C65,25,71,17.2,77,17.2C83,17.2,89,21.65,95,26.1",
      },
    ]);
  });

  test("Renders 1 dot when data only have one element", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={data.slice(0, 1)}>
        <Area
          type="monotone"
          dataKey="pv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-area")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-area-curve")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-area-dot")).toHaveLength(1);
    expectAreaCurve(container, []);
  });

  test("Renders no path when dataKey does not match the source data", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={data}>
        <Area
          type="monotone"
          dataKey="any"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-area")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-area-curve")).toHaveLength(0);
  });

  test("Renders 4 path in a stacked AreaChart", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={data}>
        <Area
          type="monotone"
          dataKey="uv"
          stackId="test"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="pv"
          stackId="test"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-area")).toHaveLength(2);
    expect(container.querySelectorAll(".recharts-area-curve")).toHaveLength(2);

    expectAreaCurve(container, [
      {
        d: "M5,43.4C11,43.6,17,43.8,23,43.8C29,43.8,35,43.8,41,43.8C47,43.8,53,44.2,59,44.2C65,44.2,71,43.888,77,43.888C83,43.888,89,44.066,95,44.244",
      },
      {
        d: "M5,33.8C11,29.666,17,25.532,23,25.532C29,25.532,35,38.208,41,38.208C47,38.208,53,5,59,5C65,5,71,28.256,77,28.256C83,28.256,89,26.65,95,25.044",
      },
    ]);
  });

  test("Renders a path in a vertical AreaChart", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={data} layout="vertical">
        <XAxis type="number" />
        <YAxis dataKey="name" type="category" />
        <Area
          type="monotone"
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-area")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-area-curve")).toHaveLength(1);

    expectAreaCurve(container, [
      {
        d: "M95,5C91.25,5.667,87.5,6.333,87.5,7C87.5,7.667,87.5,8.333,87.5,9C87.5,9.667,80,10.333,80,11C80,11.667,85.85,12.333,85.85,13C85.85,13.667,82.513,14.333,79.175,15",
      },
    ]);
  });

  test("Renders dots and labels when dot is set to true", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={data}>
        <Area
          isAnimationActive={false}
          type="monotone"
          dot
          label
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-dots")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-area-dot")).toHaveLength(6);
    expect(container.querySelectorAll(".recharts-label-list")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(6);
  });

  test("Render empty when data is empty", () => {
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={[]}>
        <Area
          type="monotone"
          dot
          label
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-area-area")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-area-curve")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-area-dots")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-label-list")).toHaveLength(0);
  });

  test("Renders null points as 0 if stacked and connectNulls is true", () => {
    const dataWithNullPV = [
      { name: "Page A", uv: 400, pv: 2400, amt: 2400 },
      { name: "Page B", uv: 300, amt: 2400 },
      { name: "Page C", uv: 300, pv: 1398, amt: 2400 },
    ];
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={dataWithNullPV}>
        <Area
          stackId="1"
          connectNulls
          type="monotone"
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          stackId="1"
          connectNulls
          type="monotone"
          dataKey="pv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          stackId="1"
          connectNulls
          type="monotone"
          dataKey="amt"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();

    expectAreaCurve(container, [
      { d: "M5,42.333C20,42.667,35,43,50,43C65,43,80,43,95,43" },
      { d: "M5,26.333C20,34.667,35,43,50,43C65,43,80,38.34,95,33.68" },
      { d: "M5,10.333C20,18.667,35,27,50,27C65,27,80,22.34,95,17.68" },
    ]);

    const curves = container.querySelectorAll(".recharts-area-curve");
    [curves[0], curves[1]].forEach((path) => {
      const d = path?.getAttribute("d");
      assertNotNull(d);
      const commands = [...d.matchAll(/[a-zA-Z][\d ,.]+/g)];
      expect(commands).toHaveLength(3);
      const pageB = commands[1]?.[0];
      assertNotNull(pageB);
      expect(pageB[0]).toBe("C");
      const [x, y] = pageB.slice(1).split(",").slice(4);
      // Page B is missing pv, so it should be treated as 0.
      // Since areas are stacked, pv should go to same point as uv.
      expect([x, y]).toEqual(["50", "43"]);
    });
  });

  test("connects across points where every stacked series is null if connectNulls is true", () => {
    const dataWithAllNullPageB = [
      { name: "Page A", uv: 400, pv: 2400, amt: 2400 },
      { name: "Page B" },
      { name: "Page C", uv: 300, pv: 1398, amt: 2400 },
    ];
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={dataWithAllNullPageB}>
        <Area
          stackId="1"
          connectNulls
          type="monotone"
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          stackId="1"
          connectNulls
          type="monotone"
          dataKey="pv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          stackId="1"
          connectNulls
          type="monotone"
          dataKey="amt"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();

    container.querySelectorAll(".recharts-area-curve").forEach((path) => {
      const d = path.getAttribute("d");
      assertNotNull(d);
      const commands = [...d.matchAll(/[a-zA-Z][\d ,.-]+/g)];
      expect(commands).toHaveLength(2);
      expect(d.startsWith("M5,")).toBe(true);
    });
  });

  test("breaks at points where every stacked series is null if connectNulls is false", () => {
    const dataWithAllNullPageB = [
      { name: "Page A", uv: 400, pv: 2400, amt: 2400 },
      { name: "Page B" },
      { name: "Page C", uv: 300, pv: 1398, amt: 2400 },
    ];
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={dataWithAllNullPageB}>
        <Area
          stackId="1"
          type="monotone"
          dataKey="uv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          stackId="1"
          type="monotone"
          dataKey="pv"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
        <Area
          stackId="1"
          type="monotone"
          dataKey="amt"
          stroke="#ff7300"
          fill="#ff7300"
          isAnimationActive={false}
        />
      </AreaChart>
    ));
    flush();

    container.querySelectorAll(".recharts-area-curve").forEach((path) => {
      const d = path.getAttribute("d");
      assertNotNull(d);
      expect([...d.matchAll(/M/g)].length).toBeGreaterThan(1);
    });
  });

  describe("AreaChart layout context", () => {
    it("should provide viewBox", () => {
      const spy = vi.fn();
      const Comp = () => {
        const vb = useViewBox();
        createEffect(
          () => vb(),
          (v) => spy(v),
        );
        return null;
      };
      render(() => (
        <AreaChart width={100} height={50} barSize={20}>
          <Comp />
        </AreaChart>
      ));
      flush();
      expect(spy).toHaveBeenCalledWith({ x: 5, y: 5, width: 90, height: 40 });
    });

    it("should provide clipPathId", () => {
      const spy = vi.fn();
      const Comp = () => {
        spy(useClipPathId());
        return null;
      };
      render(() => (
        <AreaChart width={100} height={50} barSize={20}>
          <Comp />
        </AreaChart>
      ));
      flush();
      expect(spy).toHaveBeenCalledWith(expect.stringMatching(/recharts\d+-clip/));
    });

    it("should provide width", () => {
      const spy = vi.fn();
      const Comp = () => {
        const w = useChartWidth();
        createEffect(
          () => w(),
          (v) => spy(v),
        );
        return null;
      };
      render(() => (
        <AreaChart width={100} height={50} barSize={20}>
          <Comp />
        </AreaChart>
      ));
      flush();
      expect(spy).toHaveBeenCalledWith(100);
    });

    it("should provide height", () => {
      const spy = vi.fn();
      const Comp = () => {
        const h = useChartHeight();
        createEffect(
          () => h(),
          (v) => spy(v),
        );
        return null;
      };
      render(() => (
        <AreaChart width={100} height={50} barSize={20}>
          <Comp />
        </AreaChart>
      ));
      flush();
      expect(spy).toHaveBeenCalledWith(50);
    });
  });

  // Solid-native rendering checks retained from the original subset port (these
  // pin the dot rendering / default-no-dots behaviour with the margin-based geometry).
  it("renders 1 filled area in a simple AreaChart", () => {
    const { container } = render(() => (
      <AreaChart
        width={400}
        height={400}
        data={PageData}
        margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
      >
        <Area dataKey="uv" fill="#ff7300" isAnimationActive={false} />
      </AreaChart>
    ));
    flush();

    const areas = container.querySelectorAll(".recharts-area .recharts-area-area");
    expect(areas).toHaveLength(1);
    const area = areas[0];
    expect(area).toHaveAttribute("class", "recharts-curve recharts-area-area");
    expect(area).toHaveAttribute("fill", "#ff7300");
    expect(area).toHaveAttribute(
      "d",
      "M20,20L92,110L164,110L236,200L308,129.8L380,209.9L380,380L308,380L236,380L164,380L92,380L20,380Z",
    );
  });

  it("renders one dot per point when dot is enabled", () => {
    const { container } = render(() => (
      <AreaChart
        width={400}
        height={400}
        data={PageData}
        margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
      >
        <Area dataKey="uv" fill="#ff7300" dot isAnimationActive={false} />
      </AreaChart>
    ));
    flush();

    const dotsLayer = container.querySelector(".recharts-area-dots");
    expect(dotsLayer).not.toBeNull();
    const dots = container.querySelectorAll(".recharts-area-dots .recharts-area-dot");
    expect(dots).toHaveLength(PageData.length);
    expect(dots[0]!.getAttribute("cx")).toBe("20");
    expect(dots[0]!.getAttribute("cy")).toBe("20");
  });

  it("renders a custom dot via the dot render prop (function form)", () => {
    const { container } = render(() => (
      <AreaChart
        width={400}
        height={400}
        data={PageData}
        margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
      >
        <Area
          dataKey="uv"
          fill="#ff7300"
          isAnimationActive={false}
          dot={(p) => <rect class="custom-dot" x={p.cx} y={p.cy} width={2} height={2} />}
        />
      </AreaChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-area-dots rect.custom-dot")).toHaveLength(
      PageData.length,
    );
  });

  it("renders no dots by default", () => {
    const { container } = render(() => (
      <AreaChart
        width={400}
        height={400}
        data={PageData}
        margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
      >
        <Area dataKey="uv" fill="#ff7300" isAnimationActive={false} />
      </AreaChart>
    ));
    flush();

    expect(container.querySelector(".recharts-area-dot")).toBeNull();
  });
});

describe("AreaChart (hover, stacking, brush)", () => {
  beforeEach(() => {
    mockGetBoundingClientRect({ width: 100, height: 100 });
  });

  test("Renders customized active dot when activeDot is set to be a ReactElement", () => {
    const ActiveDot = (props: { cx?: number; cy?: number }) => (
      <circle cx={props.cx} cy={props.cy} r={10} class="customized-active-dot" />
    );

    const { container } = rechartsTestRender(() => (
      <div role="main" style={{ width: "400px", height: "400px" }}>
        <AreaChart width={400} height={400} data={data}>
          <Area
            activeDot={(props) => <ActiveDot cx={props.cx} cy={props.cy} />}
            type="monotone"
            dataKey="uv"
            stroke="#ff7300"
            fill="#ff7300"
          />
          <Tooltip />
        </AreaChart>
      </div>
    ));

    const chart = container.querySelector(".recharts-wrapper");
    assertNotNull(chart);
    fireEvent.mouseMove(chart, { clientX: 200, clientY: 200 });
    flush();

    vi.runOnlyPendingTimers();
    flush();

    const dot = container.querySelectorAll(".customized-active-dot");
    expect(dot).toHaveLength(1);
  });

  test("Renders customized active dot when activeDot is set to be a function", () => {
    const activeDotRenderer: AreaProps["activeDot"] = (props) => (
      <circle cx={props.cx} cy={props.cy} r={10} class="customized-active-dot" />
    );

    const { container } = rechartsTestRender(() => (
      <div role="main" style={{ width: "400px", height: "400px" }}>
        <AreaChart width={400} height={400} data={data}>
          <Area
            activeDot={activeDotRenderer}
            type="monotone"
            dataKey="uv"
            stroke="#ff7300"
            fill="#ff7300"
          />
          <Tooltip />
        </AreaChart>
      </div>
    ));

    const chart = container.querySelector(".recharts-wrapper");
    assertNotNull(chart);
    fireEvent.mouseMove(chart, { clientX: 200, clientY: 200 });
    flush();

    vi.runOnlyPendingTimers();
    flush();

    const dot = container.querySelectorAll(".customized-active-dot");
    expect(dot).toHaveLength(1);
  });

  test("renders a stacked percentage chart", () => {
    const toPercent = (decimal: unknown) => `${(Number(decimal) * 100).toFixed(0)}%`;

    const areaSpy = vi.fn();
    const xAxisTicksSpy = vi.fn();
    const Comp = (): null => {
      createEffect(
        useAppSelector((state) => selectArea(state, "area-1", false)),
        (value) => areaSpy(value),
      );
      createEffect(
        useAppSelector((state) => selectTicksOfAxis(state, "xAxis", 0, false)),
        (value) => xAxisTicksSpy(value),
      );
      return null;
    };

    const { container } = rechartsTestRender(() => (
      <AreaChart
        width={500}
        height={400}
        data={pageData}
        stackOffset="expand"
        margin={{
          top: 10,
          right: 30,
          left: 20,
          bottom: 20,
        }}
      >
        <XAxis dataKey="name" />
        <YAxis tickFormatter={toPercent} />
        <Area dataKey="uv" stackId="1" id="area-1" />
        <Area dataKey="pv" stackId="1" />
        <Area dataKey="amt" stackId="1" />
        <Comp />
      </AreaChart>
    ));

    expect(xAxisTicksSpy).toHaveBeenLastCalledWith([
      {
        coordinate: 80,
        index: 0,
        offset: 0,
        value: "Page A",
      },
      {
        coordinate: 145,
        index: 1,
        offset: 0,
        value: "Page B",
      },
      {
        coordinate: 210,
        index: 2,
        offset: 0,
        value: "Page C",
      },
      {
        coordinate: 275,
        index: 3,
        offset: 0,
        value: "Page D",
      },
      {
        coordinate: 340,
        index: 4,
        offset: 0,
        value: "Page E",
      },
      {
        coordinate: 405,
        index: 5,
        offset: 0,
        value: "Page F",
      },
      {
        coordinate: 470,
        index: 6,
        offset: 0,
        value: "Page G",
      },
    ]);

    expect(areaSpy).toHaveBeenLastCalledWith({
      baseLine: [
        {
          payload: { amt: 1400, name: "Page A", pv: 800, uv: 590 },
          x: 80,
          y: 350,
        },
        {
          payload: { amt: 1400, name: "Page B", pv: 800, uv: 590 },
          x: 145,
          y: 350,
        },
        {
          payload: { amt: 1506, name: "Page C", pv: 967, uv: 868 },
          x: 210,
          y: 350,
        },
        {
          payload: { amt: 989, name: "Page D", pv: 1098, uv: 1397 },
          x: 275,
          y: 350,
        },
        {
          payload: { amt: 1228, name: "Page E", pv: 1200, uv: 1480 },
          x: 340,
          y: 350,
        },
        {
          payload: { amt: 1100, name: "Page F", pv: 1108, uv: 1520 },
          x: 405,
          y: 350,
        },
        {
          payload: { amt: 1700, name: "Page G", pv: 680, uv: 1400 },
          x: 470,
          y: 350,
        },
      ],
      isRange: false,
      points: [
        {
          payload: { amt: 1400, name: "Page A", pv: 800, uv: 590 },
          value: [0, 0.2114695340501792],
          x: 80,
          y: 278.10035842293905,
        },
        {
          payload: { amt: 1400, name: "Page B", pv: 800, uv: 590 },
          value: [0, 0.2114695340501792],
          x: 145,
          y: 278.10035842293905,
        },
        {
          payload: { amt: 1506, name: "Page C", pv: 967, uv: 868 },
          value: [0, 0.25980245435498356],
          x: 210,
          y: 261.6671655193056,
        },
        {
          payload: { amt: 989, name: "Page D", pv: 1098, uv: 1397 },
          value: [0, 0.40097588978185994],
          x: 275,
          y: 213.66819747416764,
        },
        {
          payload: { amt: 1228, name: "Page E", pv: 1200, uv: 1480 },
          value: [0, 0.37871033776867963],
          x: 340,
          y: 221.23848515864896,
        },
        {
          payload: { amt: 1100, name: "Page F", pv: 1108, uv: 1520 },
          value: [0, 0.40772532188841204],
          x: 405,
          y: 211.3733905579399,
        },
        {
          payload: { amt: 1700, name: "Page G", pv: 680, uv: 1400 },
          value: [0, 0.37037037037037035],
          x: 470,
          y: 224.07407407407408,
        },
      ],
    });

    expectAreaCurve(container, [
      {
        d: "M80,278.1L145,278.1L210,261.667L275,213.668L340,221.238L405,211.373L470,224.074",
      },
      {
        d: "M80,180.609L145,180.609L210,163.26L275,106.515L340,116.837L405,110.322L470,162.91",
      },
      {
        d: "M80,10L145,10L210,10L275,10L340,10L405,10L470,10",
      },
    ]);
  });

  test("renders a stacked chart when x-axis is of type number", () => {
    const dataWithNumberAsKey = [
      { xKey: 4000, uv: 400, pv: 2400 },
      { xKey: 6000, uv: 300, pv: 4567 },
      { xKey: 8000, uv: 300, pv: 1398 },
      { xKey: 10000, uv: 200, pv: 9800 },
      { xKey: 12000, uv: 278, pv: 3908 },
      { xKey: 14000, uv: 189, pv: 4800 },
    ];

    const areaSpy = vi.fn();
    const xAxisTicksSpy = vi.fn();
    const Comp = (): null => {
      createEffect(
        useAppSelector((state) => selectArea(state, "area-1", false)),
        (value) => areaSpy(value),
      );
      createEffect(
        useAppSelector((state) => selectTicksOfAxis(state, "xAxis", 0, false)),
        (value) => xAxisTicksSpy(value),
      );
      return null;
    };

    const { container } = rechartsTestRender(() => (
      <AreaChart width={500} height={400} data={dataWithNumberAsKey}>
        <XAxis type="number" dataKey="xKey" domain={["dataMin", "dataMax"]} />
        <Area dataKey="uv" stackId="1" id="area-1" />
        <Area dataKey="pv" stackId="1" />
        <Comp />
      </AreaChart>
    ));

    expect(xAxisTicksSpy).toHaveBeenLastCalledWith([
      {
        coordinate: 5,
        index: 0,
        offset: 0,
        value: 4000,
      },
      {
        coordinate: 127.5,
        index: 1,
        offset: 0,
        value: 6500,
      },
      {
        coordinate: 250,
        index: 2,
        offset: 0,
        value: 9000,
      },
      {
        coordinate: 372.5,
        index: 3,
        offset: 0,
        value: 11500,
      },
      {
        coordinate: 495,
        index: 4,
        offset: 0,
        value: 14000,
      },
    ]);

    expectAreaCurve(container, [
      {
        d: "M5,350.6L103,354.2L201,354.2L299,357.8L397,354.992L495,358.196",
      },
      {
        d: "M5,264.2L103,189.788L201,303.872L299,5L397,214.304L495,185.396",
      },
    ]);

    expectLastCalledWith(areaSpy, {
      baseLine: [
        {
          payload: { pv: 2400, uv: 400, xKey: 4000 },
          x: 5,
          y: 365,
        },
        {
          payload: { pv: 4567, uv: 300, xKey: 6000 },
          x: 103,
          y: 365,
        },
        {
          payload: { pv: 1398, uv: 300, xKey: 8000 },
          x: 201,
          y: 365,
        },
        {
          payload: { pv: 9800, uv: 200, xKey: 10000 },
          x: 299,
          y: 365,
        },
        {
          payload: { pv: 3908, uv: 278, xKey: 12000 },
          x: 397,
          y: 365,
        },
        {
          payload: { pv: 4800, uv: 189, xKey: 14000 },
          x: 495,
          y: 365,
        },
      ],
      isRange: false,
      points: [
        {
          payload: { pv: 2400, uv: 400, xKey: 4000 },
          value: [0, 400],
          x: 5,
          y: 350.59999999999997,
        },
        {
          payload: { pv: 4567, uv: 300, xKey: 6000 },
          value: [0, 300],
          x: 103,
          y: 354.2,
        },
        {
          payload: { pv: 1398, uv: 300, xKey: 8000 },
          value: [0, 300],
          x: 201,
          y: 354.2,
        },
        {
          payload: { pv: 9800, uv: 200, xKey: 10000 },
          value: [0, 200],
          x: 299,
          y: 357.8,
        },
        {
          payload: { pv: 3908, uv: 278, xKey: 12000 },
          value: [0, 278],
          x: 397,
          y: 354.992,
        },
        {
          payload: { pv: 4800, uv: 189, xKey: 14000 },
          value: [0, 189],
          x: 495,
          y: 358.19599999999997,
        },
      ],
    });
  });

  test("renders a stacked chart when stackId is a number", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <AreaChart width={500} height={400} data={pageData}>
        <Area dataKey="uv" stackId="1" id="area-0" />
        <Area dataKey="pv" stackId="1" />
        {props.children}
      </AreaChart>
    ));

    const { container, spy } = renderTestCase((state) => selectArea(state, "area-0", false));

    // if number stackId breaks this will return an empty array
    expectAreaCurve(container, [
      {
        d: "M5,312.821L86.667,312.821L168.333,274.1L250,200.418L331.667,188.857L413.333,183.286L495,200",
      },
      {
        d: "M5,201.393L86.667,201.393L168.333,139.411L250,47.482L331.667,21.714L413.333,28.957L495,105.286",
      },
    ]);

    expectLastCalledWith(spy, {
      baseLine: [
        {
          payload: { amt: 1400, name: "Page A", pv: 800, uv: 590 },
          x: 5,
          y: 395,
        },
        {
          payload: { amt: 1400, name: "Page B", pv: 800, uv: 590 },
          x: 86.66666666666667,
          y: 395,
        },
        {
          payload: { amt: 1506, name: "Page C", pv: 967, uv: 868 },
          x: 168.33333333333334,
          y: 395,
        },
        {
          payload: { amt: 989, name: "Page D", pv: 1098, uv: 1397 },
          x: 250,
          y: 395,
        },
        {
          payload: { amt: 1228, name: "Page E", pv: 1200, uv: 1480 },
          x: 331.6666666666667,
          y: 395,
        },
        {
          payload: { amt: 1100, name: "Page F", pv: 1108, uv: 1520 },
          x: 413.33333333333337,
          y: 395,
        },
        {
          payload: { amt: 1700, name: "Page G", pv: 680, uv: 1400 },
          x: 495,
          y: 395,
        },
      ],
      isRange: false,
      points: [
        {
          payload: { amt: 1400, name: "Page A", pv: 800, uv: 590 },
          value: [0, 590],
          x: 5,
          y: 312.82142857142856,
        },
        {
          payload: { amt: 1400, name: "Page B", pv: 800, uv: 590 },
          value: [0, 590],
          x: 86.66666666666667,
          y: 312.82142857142856,
        },
        {
          payload: { amt: 1506, name: "Page C", pv: 967, uv: 868 },
          value: [0, 868],
          x: 168.33333333333334,
          y: 274.09999999999997,
        },
        {
          payload: { amt: 989, name: "Page D", pv: 1098, uv: 1397 },
          value: [0, 1397],
          x: 250,
          y: 200.41785714285714,
        },
        {
          payload: { amt: 1228, name: "Page E", pv: 1200, uv: 1480 },
          value: [0, 1480],
          x: 331.6666666666667,
          y: 188.85714285714286,
        },
        {
          payload: { amt: 1100, name: "Page F", pv: 1108, uv: 1520 },
          value: [0, 1520],
          x: 413.33333333333337,
          y: 183.2857142857143,
        },
        {
          payload: { amt: 1700, name: "Page G", pv: 680, uv: 1400 },
          value: [0, 1400],
          x: 495,
          y: 200,
        },
      ],
    });
  });

  describe("<AreaChart /> - Pure Rendering", () => {
    const areaDotSpy = vi.fn();
    const tickSpy = vi.fn();

    beforeEach(() => {
      areaDotSpy.mockClear();
      tickSpy.mockClear();
    });

    const Chart = () => (
      <AreaChart width={400} height={400} data={data}>
        <Area isAnimationActive={false} type="monotone" label dataKey="uv" dot={areaDotSpy} />
        <Tooltip />
        <XAxis tick={tickSpy} />
        <YAxis />
        <Brush />
      </AreaChart>
    );

    // protect against the future where someone might mess up our clean rendering
    test("should only render Area once when the mouse enters and moves", () => {
      const { container } = rechartsTestRender(() => <Chart />);

      expect(areaDotSpy).toHaveBeenCalledTimes(data.length);
      expect(tickSpy).toHaveBeenCalledTimes(3);

      fireEvent.mouseEnter(container, { clientX: 30, clientY: 200 });
      flush();
      fireEvent.mouseMove(container, { clientX: 200, clientY: 200 });
      flush();
      fireEvent.mouseLeave(container);
      flush();

      expect(areaDotSpy).toHaveBeenCalledTimes(data.length);
      expect(tickSpy).toHaveBeenCalledTimes(3);
    });

    // protect against the future where someone might mess up our clean rendering
    test("should only render Area once when the brush moves but doesn't change start/end indices", () => {
      const { container } = rechartsTestRender(() => <Chart />);

      expect(areaDotSpy).toHaveBeenCalledTimes(data.length);
      expect(tickSpy).toHaveBeenCalledTimes(3);

      const brushSlide = container.querySelector(".recharts-brush-slide");
      assertNotNull(brushSlide);
      fireEvent.mouseDown(brushSlide);
      flush();
      fireEvent.mouseMove(brushSlide, { clientX: 200, clientY: 200 });
      flush();
      fireEvent.mouseUp(window);
      flush();

      expect(areaDotSpy).toHaveBeenCalledTimes(data.length);
      expect(tickSpy).toHaveBeenCalledTimes(3);
    });
  });

  describe("<AreaChart /> + Brush", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <AreaChart width={400} height={400} data={data}>
        <Area isAnimationActive={false} type="monotone" label dataKey="uv" />
        <Tooltip />
        <XAxis />
        <YAxis />
        <Brush />
        {props.children}
      </AreaChart>
    ));

    test("should only show the last data when the brush travelers all moved to the right", () => {
      const { container } = renderTestCase();

      const leftBrushTraveler = container.querySelector(".recharts-brush-traveller");
      assertNotNull(leftBrushTraveler);
      assertNotNull(window);
      fireEvent.mouseDown(leftBrushTraveler);
      flush();
      fireEvent.mouseMove(window, { clientX: 400, clientY: 0 });
      flush();
      fireEvent.mouseUp(window);
      flush();

      expect(leftBrushTraveler?.firstChild).toHaveAttribute("x", "390"); // not sure why the drag end at x: 390
      expect(container.querySelectorAll(".recharts-area-dot")).toHaveLength(1);
    });

    test("should only show the first data when the brush travelers all moved to the left", () => {
      const { container } = renderTestCase();

      const rightBrushTraveler = container.querySelectorAll(".recharts-brush-traveller")[1];
      assertNotNull(rightBrushTraveler);
      fireEvent.mouseDown(rightBrushTraveler, { clientX: 400, clientY: 0 });
      flush();
      fireEvent.mouseMove(window, { clientX: 0, clientY: 0 });
      flush();
      fireEvent.mouseUp(window);
      flush();

      // not sure why the drag ended at x: 65, but it did close to the 1st point but not 2nd
      expect(rightBrushTraveler?.firstChild).toHaveAttribute("x", "65");
      expect(container.querySelectorAll(".recharts-area-dot")).toHaveLength(1);
    });
  });

  test("Renders two active dots for ranged Area chart on hover", () => {
    const { container } = rechartsTestRender(() => (
      <AreaChart width={400} height={200} data={rangeData}>
        <Area
          type="monotone"
          dataKey="temperature"
          stroke="#8884d8"
          fill="#8884d8"
          activeDot={{ class: "customized-active-dot", r: 8, stroke: "red" }}
        />
        <Tooltip />
        <XAxis dataKey="day" />
        <YAxis />
      </AreaChart>
    ));
    const chart = container.querySelector(".recharts-wrapper");
    assertNotNull(chart);
    fireEvent.mouseMove(chart, { clientX: 100, clientY: 100 });
    flush();
    vi.runOnlyPendingTimers();
    flush();

    const dots = container.querySelectorAll(".customized-active-dot");
    const tooltip = container.querySelector(".recharts-tooltip-wrapper");
    expect(dots.length).toBe(2);
    expect(tooltip).not.toBeNull();
  });
});
