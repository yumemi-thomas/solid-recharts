// Ported from recharts 3.11.3 test/chart/chartEvents.spec.tsx.
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { flush } from "solid-js";
import { fireEvent } from "@solidjs/testing-library";
import {
  SankeyChartCase,
  SunburstChartCase,
  TreemapChartCase,
  allCartesianChartsExcept,
  allCharts,
  onlyCompact,
} from "../helper/parameterizedTestCases";
import type { MouseHandlerDataParam } from "../../src/synchronisation/types";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { rechartsTestRender } from "../helper/rechartsTestRender";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Funnel,
  FunnelChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "../../src";
import { PageData } from "../_data";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";
import { mockTouchingElement } from "../helper/mockTouchingElement";
import { assertNotNull } from "../helper/assertNotNull";

/**
 * These three charts accept the same named events - but they only trigger them when user interacts with the graphics.
 * There are no calls when user interacts with the chart area alone.
 */
const chartsThatSupportWrapperEvents = allCartesianChartsExcept([
  TreemapChartCase,
  SankeyChartCase,
  SunburstChartCase,
]);

function expectLastCalledWithData(spy: Mock, expectedNextState: MouseHandlerDataParam) {
  const lastCall = spy.mock.lastCall;
  assertNotNull(lastCall);
  // first argument is the nextState object, second argument is the DOM event
  expect(lastCall).toHaveLength(2);
  expect(lastCall[0]).toEqual(expectedNextState);
  expect(lastCall[1]).toBeInstanceOf(Object);
}

const spies = {
  onClick: vi.fn(),
  onMouseEnter: vi.fn(),
  onMouseMove: vi.fn(),
  onMouseLeave: vi.fn(),
  onTouchStart: vi.fn(),
  onTouchMove: vi.fn(),
  onTouchEnd: vi.fn(),
};

function getSurface(chartContainer: HTMLElement): Element {
  const surface = chartContainer.querySelector(".recharts-surface");
  assertNotNull(surface);
  return surface;
}

/**
 * React derives mouseenter and mouseleave from the bubbling mouseover and mouseout. The browser sends them
 * to every ancestor that the pointer enters or leaves.
 */
function getWrapper(chartContainer: HTMLElement): Element {
  return chartContainer.querySelector(".recharts-wrapper") ?? getSurface(chartContainer);
}

describe("chart wrapper events", () => {
  beforeEach(() => {
    Object.values(spies).forEach((spy) => spy.mockClear());
  });

  describe.each(chartsThatSupportWrapperEvents)("in $testName", ({ ChartElement }) => {
    it("should not call any chart events without user interaction", () => {
      rechartsTestRender(() => <ChartElement />);
      Object.values(spies).forEach((spy) => {
        expect(spy).not.toHaveBeenCalled();
      });
    });

    it("should call onClick when user clicks on the chart", () => {
      const { container } = rechartsTestRender(() => <ChartElement onClick={spies.onClick} />);
      fireEvent.click(getSurface(container), { clientX: 10, clientY: 10 });
      flush();
      // external handler middleware is called within requestAnimationFrame
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onClick).toHaveBeenCalled();
    });

    it("should call onMouseEnter, onMouseMove, and onMouseLeave when user hovers over the chart", () => {
      const { container } = rechartsTestRender(() => (
        <ChartElement
          onMouseEnter={spies.onMouseEnter}
          onMouseMove={spies.onMouseMove}
          onMouseLeave={spies.onMouseLeave}
        />
      ));
      fireEvent.mouseEnter(getWrapper(container), { clientX: 10, clientY: 10 });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onMouseEnter).toHaveBeenCalledTimes(1);
      expect(spies.onMouseMove).not.toHaveBeenCalled();
      expect(spies.onMouseLeave).not.toHaveBeenCalled();
      fireEvent.mouseMove(getSurface(container), { clientX: 20, clientY: 20 });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onMouseMove).toHaveBeenCalled();
      expect(spies.onMouseLeave).not.toHaveBeenCalled();
      fireEvent.mouseLeave(getWrapper(container));
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onMouseLeave).toHaveBeenCalled();
    });

    it("should call onTouchStart, onTouchMove, and onTouchEnd when user touches the chart", () => {
      const { container } = rechartsTestRender(() => (
        <ChartElement
          onTouchStart={spies.onTouchStart}
          onTouchMove={spies.onTouchMove}
          onTouchEnd={spies.onTouchEnd}
        />
      ));
      fireEvent.touchStart(getSurface(container), {
        changedTouches: [{ pageX: 10, pageY: 10 }],
      });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onTouchStart).toHaveBeenCalled();
      expect(spies.onTouchMove).not.toHaveBeenCalled();
      expect(spies.onTouchEnd).not.toHaveBeenCalled();
      fireEvent.touchMove(getSurface(container), {
        changedTouches: [{ pageX: 20, pageY: 20 }],
      });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onTouchMove).toHaveBeenCalled();
      expect(spies.onTouchEnd).not.toHaveBeenCalled();
      fireEvent.touchEnd(getSurface(container), {
        changedTouches: [{ pageX: 20, pageY: 20 }],
      });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expect(spies.onTouchEnd).toHaveBeenCalled();
    });
  });

  describe.each(onlyCompact(allCharts))("$testName", ({ ChartElement, tooltipIndex }) => {
    it("should not call onClick when user clicks on the chart", () => {
      const { container } = rechartsTestRender(() => <ChartElement onClick={spies.onClick} />);
      const surface = container.querySelector(".recharts-surface");
      assertNotNull(surface);
      fireEvent.click(surface, { clientX: 10, clientY: 10 });
      flush();
      expect(spies.onClick).not.toHaveBeenCalled();
    });

    it("should not call onMouseEnter, onMouseMove, or onMouseLeave", () => {
      const { container } = rechartsTestRender(() => (
        <ChartElement
          onMouseEnter={spies.onMouseEnter}
          onMouseMove={spies.onMouseMove}
          onMouseLeave={spies.onMouseLeave}
        />
      ));
      const surface = getSurface(container);
      fireEvent.mouseEnter(getWrapper(container), { clientX: 10, clientY: 10 });
      flush();
      fireEvent.mouseMove(surface, { clientX: 20, clientY: 20 });
      flush();
      fireEvent.mouseLeave(getWrapper(container));
      flush();
      expect(spies.onMouseEnter).not.toHaveBeenCalled();
      expect(spies.onMouseMove).not.toHaveBeenCalled();
      expect(spies.onMouseLeave).not.toHaveBeenCalled();
    });

    it("should not call onTouchStart, onTouchMove, or onTouchEnd", () => {
      mockTouchingElement(tooltipIndex, "uv");

      const { container } = rechartsTestRender(() => (
        <ChartElement
          onTouchStart={spies.onTouchStart}
          onTouchMove={spies.onTouchMove}
          onTouchEnd={spies.onTouchEnd}
        />
      ));
      const surface = getSurface(container);
      fireEvent.touchStart(surface, { touches: [{ clientX: 20, clientY: 20 }] });
      flush();
      fireEvent.touchMove(surface, { touches: [{ clientX: 20, clientY: 20 }] });
      flush();
      fireEvent.touchEnd(surface);
      flush();
      expect(spies.onTouchStart).not.toHaveBeenCalled();
      expect(spies.onTouchMove).not.toHaveBeenCalled();
      expect(spies.onTouchEnd).not.toHaveBeenCalled();
    });
  });
});

describe("chart wrapper event data", () => {
  beforeEach(() => {
    Object.values(spies).forEach((spy) => spy.mockClear());
    mockGetBoundingClientRect({ width: 100, height: 100 });
  });

  describe("when Tooltip has trigger=click", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <BarChart width={400} height={400} data={PageData} {...spies}>
        <Bar dataKey="uv" />
        <Tooltip trigger="click" />
        <XAxis dataKey="name" />
        {props.children}
      </BarChart>
    ));

    it("should pass tooltip state to onClick when user clicks on the chart", () => {
      const { container } = renderTestCase();
      fireEvent.click(getSurface(container), { clientX: 10, clientY: 10 });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expectLastCalledWithData(spies.onClick, {
        activeCoordinate: { x: 37.5, y: 10 },
        activeDataKey: undefined,
        activeIndex: "0",
        activeLabel: "Page A",
        activeTooltipIndex: "0",
        isTooltipActive: true,
      });
    });
  });

  describe.each(["hover", undefined] as const)("when Tooltip has trigger=%s", (trigger) => {
    const renderTestCase = createSelectorTestCase((props) => (
      <BarChart
        width={400}
        height={400}
        data={PageData}
        {...spies}
        throttledEvents={["mouseenter", "mousemove", "mouseleave"]}
      >
        <Bar dataKey="uv" />
        <Tooltip trigger={trigger} />
        <XAxis dataKey="name" />
        {props.children}
      </BarChart>
    ));

    it("should pass tooltip state to onMouseEnter, onMouseMove, and onMouseLeave when user hovers over the chart", () => {
      const { container } = renderTestCase();
      expect(spies.onMouseEnter).toHaveBeenCalledTimes(0);
      fireEvent.mouseEnter(getWrapper(container), { clientX: 10, clientY: 10 });
      flush();
      vi.runOnlyPendingTimers();
      flush();
      expect(spies.onMouseEnter).toHaveBeenCalledTimes(1);
      expectLastCalledWithData(spies.onMouseEnter, {
        activeCoordinate: { x: 37.5, y: 10 },
        activeDataKey: undefined,
        activeIndex: "0",
        activeLabel: "Page A",
        activeTooltipIndex: "0",
        isTooltipActive: true,
      });
      fireEvent.mouseMove(getSurface(container), { clientX: 20, clientY: 20 });
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expectLastCalledWithData(spies.onMouseMove, {
        activeCoordinate: { x: 37.5, y: 20 },
        activeDataKey: undefined,
        activeIndex: "0",
        activeLabel: "Page A",
        activeTooltipIndex: "0",
        isTooltipActive: true,
      });
      fireEvent.mouseLeave(getWrapper(container));
      flush();
      vi.runOnlyPendingTimers();
      flush();

      expectLastCalledWithData(spies.onMouseLeave, {
        activeCoordinate: {
          x: 37.5,
          y: 20,
        },
        activeDataKey: undefined,
        activeIndex: null,
        activeLabel: undefined,
        activeTooltipIndex: null,
        isTooltipActive: false,
      });
    });
  });
});

describe("events that the graphical items and axes only forward", () => {
  const onDoubleClick = vi.fn();
  const onContextMenu = vi.fn();
  const handlers = { onDoubleClick, onContextMenu };

  beforeEach(() => {
    onDoubleClick.mockClear();
    onContextMenu.mockClear();
  });

  const size = { width: 300, height: 300 };

  it.each([
    {
      name: "Bar",
      selector: ".recharts-bar-rectangle",
      data: { value: 400 },
      chart: () => (
        <BarChart {...size} data={PageData}>
          <Bar dataKey="uv" isAnimationActive={false} {...handlers} />
        </BarChart>
      ),
    },
    {
      name: "Scatter",
      selector: ".recharts-scatter-symbol",
      data: { payload: PageData[0] },
      chart: () => (
        <ScatterChart {...size} data={PageData}>
          <Scatter dataKey="uv" isAnimationActive={false} {...handlers} />
        </ScatterChart>
      ),
    },
    {
      name: "Funnel",
      selector: ".recharts-funnel-trapezoid",
      data: { payload: expect.objectContaining({ uv: 400 }) },
      chart: () => (
        <FunnelChart {...size}>
          <Funnel data={PageData} dataKey="uv" isAnimationActive={false} {...handlers} />
        </FunnelChart>
      ),
    },
    {
      name: "Pie",
      selector: ".recharts-pie-sector",
      data: { value: 400 },
      chart: () => (
        <PieChart {...size}>
          <Pie data={PageData} dataKey="uv" isAnimationActive={false} {...handlers} />
        </PieChart>
      ),
    },
    {
      name: "RadialBar",
      selector: ".recharts-radial-bar-sector",
      data: { uv: 400 },
      chart: () => (
        <RadialBarChart {...size} data={PageData}>
          <RadialBar dataKey="uv" isAnimationActive={false} {...handlers} />
        </RadialBarChart>
      ),
    },
    {
      name: "XAxis",
      selector: ".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-label",
      data: { value: "Page A" },
      chart: () => (
        <BarChart {...size} data={PageData}>
          <XAxis dataKey="name" interval={0} {...handlers} />
        </BarChart>
      ),
    },
    {
      name: "YAxis",
      selector: ".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-label",
      data: { value: 0 },
      chart: () => (
        <BarChart {...size} data={PageData}>
          <YAxis {...handlers} />
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ),
    },
    {
      name: "PolarAngleAxis",
      selector: ".recharts-polar-angle-axis-tick",
      data: { value: "Page A" },
      chart: () => (
        <RadarChart {...size} data={PageData}>
          <PolarAngleAxis dataKey="name" {...handlers} />
        </RadarChart>
      ),
    },
    {
      name: "PolarRadiusAxis",
      selector: ".recharts-polar-radius-axis-tick",
      data: { value: 0 },
      chart: () => (
        <RadarChart {...size} data={PageData}>
          <PolarRadiusAxis {...handlers} />
          <Radar dataKey="uv" isAnimationActive={false} />
        </RadarChart>
      ),
    },
  ])("$name calls the handlers with the data, the index and the event", (testCase) => {
    const { container } = rechartsTestRender(testCase.chart);
    const element = container.querySelector(testCase.selector);
    assertNotNull(element);
    fireEvent.dblClick(element);
    fireEvent.contextMenu(element);
    expect(onDoubleClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(testCase.data),
      0,
      expect.objectContaining({ type: "dblclick" }),
    );
    expect(onContextMenu).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(testCase.data),
      0,
      expect.objectContaining({ type: "contextmenu" }),
    );
  });

  it("Line, Area and Radar call onDoubleClick", () => {
    const onLine = vi.fn();
    const onArea = vi.fn();
    const onRadar = vi.fn();
    const { container } = rechartsTestRender(() => (
      <>
        <LineChart {...size} data={PageData}>
          <Line dataKey="uv" isAnimationActive={false} onDoubleClick={onLine} />
        </LineChart>
        <AreaChart {...size} data={PageData}>
          <Area dataKey="uv" isAnimationActive={false} onDoubleClick={onArea} />
        </AreaChart>
        <RadarChart {...size} data={PageData}>
          <Radar dataKey="uv" isAnimationActive={false} onDoubleClick={onRadar} />
        </RadarChart>
      </>
    ));
    for (const selector of [
      ".recharts-line-curve",
      ".recharts-area-area",
      ".recharts-radar-polygon .recharts-polygon",
    ]) {
      const element = container.querySelector(selector);
      assertNotNull(element);
      fireEvent.dblClick(element);
    }
    const event = expect.objectContaining({ type: "dblclick" });
    expect(onLine).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ class: "recharts-line-curve" }),
      event,
    );
    expect(onArea).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ class: "recharts-area-area" }),
      event,
    );
    expect(onRadar).toHaveBeenCalledExactlyOnceWith(event);
  });
});
