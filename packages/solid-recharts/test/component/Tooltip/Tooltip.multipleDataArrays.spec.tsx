import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@solidjs/testing-library";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import {
  ComposedChart,
  Legend,
  Line,
  Tooltip,
  useActiveTooltipDataPoints,
  XAxis,
  YAxis,
} from "../../../src";
import {
  selectAxisScale,
  selectCartesianGraphicalItemsData,
  selectDisplayedData,
} from "../../../src/state/selectors/axisSelectors";
import { selectActiveTooltipIndex } from "../../../src/state/selectors/tooltipSelectors";
import { expectTooltipPayload, showTooltipOnCoordinate } from "./tooltipTestHelpers";
import { composedChartMouseHoverTooltipSelector } from "./tooltipMouseHoverSelectors";
import { mockGetBoundingClientRect } from "../../helper/mockGetBoundingClientRect";
import { expectLastCalledWith } from "../../helper/expectLastCalledWith";
import { expectLastCalledWithScale } from "../../helper/expectScale";
import { expectLines } from "../../helper/expectLine";
import { assertNotNull } from "../../helper/assertNotNull";

/*
 * Ported from recharts 3.11.3 test/component/Tooltip/Tooltip.multipleDataArrays.spec.tsx
 * (reproducing https://github.com/recharts/recharts/issues/3044 — two <Line>s each
 * with their own `data`). Ported the robust, soup-free selector value assertions
 * (combined item data, displayed data, golden scale + scale.map) plus the
 * active-index hover/defaultIndex tests. Solid deviations: selectors return
 * Accessors spied via createSelectorTestCase, so exact React render-count
 * assertions (toHaveBeenCalledTimes) are relaxed to value parity
 * (expectLastCalledWith); the `toBeRechartsScale` custom matcher is replaced by
 * expectLastCalledWithScale.
 */

describe("Tooltip in chart with multiple data arrays", () => {
  beforeEach(() => {
    mockGetBoundingClientRect({ width: 100, height: 100 });
  });

  const data1 = [
    { xAxis: 10, y1: 4 },
    { xAxis: 20, y1: 10 },
    { xAxis: 30, y1: 6 },
    { xAxis: 40, y1: 8 },
  ];

  const data2 = [
    { xAxis: 5, y2: 9 },
    { xAxis: 12, y2: 7 },
    { xAxis: 13, y2: 8 },
    { xAxis: 18, y2: 12 },
    { xAxis: 25, y2: 12 },
    { xAxis: 30, y2: 12 },
  ];

  describe("with default props", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <ComposedChart width={500} height={300}>
        <XAxis dataKey="xAxis" type="number" />
        <YAxis />
        <Tooltip />
        <Legend />
        <Line dataKey="y1" data={data1} isAnimationActive={false} />
        <Line dataKey="y2" data={data2} isAnimationActive={false} />
        {props.children}
      </ComposedChart>
    ));

    it("should select activeTooltipDataPoints", () => {
      const { container, spy } = renderTestCase(useActiveTooltipDataPoints);

      expectLastCalledWith(spy, undefined);
      expect(spy).toHaveBeenCalledTimes(1);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 387.5,
        clientY: 100,
      });

      expectLastCalledWith(spy, [
        { xAxis: 30, y1: 6 },
        { xAxis: 30, y2: 12 },
      ]);
      expect(spy).toHaveBeenCalledTimes(2);

      // it is important that the data points are equal by reference because ActivePoints uses strict equality to compare them
      const activePoints = spy.mock.lastCall?.[0];
      assertNotNull(activePoints);
      expect(activePoints[0]).toBe(data1[2]);
      expect(activePoints[1]).toBe(data2[5]);
    });

    it("should render two lines", () => {
      const { container } = renderTestCase();
      expectLines(container, [
        { d: "M172.5,111.667L280,31.667L387.5,85L495,58.333" },
        { d: "M118.75,45L194,71.667L204.75,58.333L258.5,5L333.75,5L387.5,5" },
      ]);
    });

    it("should select individual items data", () => {
      const { spy } = renderTestCase((state) =>
        selectCartesianGraphicalItemsData(state, "xAxis", 0),
      );

      expectLastCalledWith(spy, [
        { xAxis: 10, y1: 4 },
        { xAxis: 20, y1: 10 },
        { xAxis: 30, y1: 6 },
        { xAxis: 40, y1: 8 },
        { xAxis: 5, y2: 9 },
        { xAxis: 12, y2: 7 },
        { xAxis: 13, y2: 8 },
        { xAxis: 18, y2: 12 },
        { xAxis: 25, y2: 12 },
        { xAxis: 30, y2: 12 },
      ]);
    });

    it("should select displayed data", () => {
      const { spy } = renderTestCase((state) => selectDisplayedData(state, "xAxis", 0, false));

      expectLastCalledWith(spy, [
        { xAxis: 10, y1: 4 },
        { xAxis: 20, y1: 10 },
        { xAxis: 30, y1: 6 },
        { xAxis: 40, y1: 8 },
        { xAxis: 5, y2: 9 },
        { xAxis: 12, y2: 7 },
        { xAxis: 13, y2: 8 },
        { xAxis: 18, y2: 12 },
        { xAxis: 25, y2: 12 },
        { xAxis: 30, y2: 12 },
      ]);
    });

    it("should select scale", () => {
      const { spy } = renderTestCase((state) => selectAxisScale(state, "xAxis", 0, false));

      expectLastCalledWithScale(spy, { domain: [0, 40], range: [65, 495] });
      const scale = spy.mock.lastCall?.[0];
      assertNotNull(scale);
      expect(scale.map(5)).toBe(118.75);
      expect(scale.map(30)).toBe(387.5);
      expect(scale.map(40)).toBe(495);
    });

    it("should highlight the first dot when hovering the first xaxis tick", () => {
      const { container, spy } = renderTestCase(selectActiveTooltipIndex);
      expectLastCalledWith(spy, null);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 118.75,
        clientY: 100,
      });
      // this is 4 because the tick is at xAxis=5 which is the fifth point in the displayedData array
      expectLastCalledWith(spy, "4");
    });

    it("should highlight the last dot when hovering the last xaxis tick", () => {
      const { container, spy } = renderTestCase(selectActiveTooltipIndex);
      expectLastCalledWith(spy, null);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 495,
        clientY: 100,
      });
      // this is 3 because the tick is at xAxis=40 which is the fourth point in the displayedData array
      expectLastCalledWith(spy, "3");
    });
  });

  describe("with defaultIndex=0", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <ComposedChart width={500} height={300}>
        <XAxis dataKey="xAxis" type="number" />
        <YAxis />
        <Tooltip defaultIndex={0} />
        <Legend />
        <Line dataKey="y1" data={data1} isAnimationActive={false} />
        <Line dataKey="y2" data={data2} isAnimationActive={false} />
        {props.children}
      </ComposedChart>
    ));

    it("should highlight the first dot", () => {
      const { spy } = renderTestCase(selectActiveTooltipIndex);
      expectLastCalledWith(spy, "0");
    });
  });

  describe("when a series has no point at the hovered label", () => {
    // https://github.com/recharts/recharts/issues/7903
    it("should leave the series out of the tooltip and draw no active dot for it on a number axis", () => {
      const seriesA = [0, 1, 2, 3, 4, 5].map((x) => ({ x, value: x + 1 }));
      const seriesB = [3, 4, 5].map((x) => ({ x, value: x + 2 }));
      const { container } = render(() => (
        <ComposedChart width={500} height={300}>
          <XAxis dataKey="x" type="number" />
          <YAxis />
          <Tooltip />
          <Line dataKey="value" name="A" data={seriesA} />
          <Line dataKey="value" name="B" data={seriesB} />
        </ComposedChart>
      ));

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 65,
        clientY: 100,
      });
      expectTooltipPayload(container, "0", ["A : 1"]);
      expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(1);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 118.75,
        clientY: 100,
      });
      expectTooltipPayload(container, "1", ["A : 2"]);
      expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(1);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 172.5,
        clientY: 100,
      });
      expectTooltipPayload(container, "2", ["A : 3"]);
      expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(1);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 226.25,
        clientY: 100,
      });
      expectTooltipPayload(container, "3", ["A : 4", "B : 5"]);
      expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(2);
    });

    it("should leave the series out of the tooltip on a category axis with allowDuplicatedCategory=false", () => {
      const seriesA = [
        { name: "a", value: 1 },
        { name: "b", value: 2 },
        { name: "c", value: 3 },
        { name: "d", value: 4 },
      ];
      const seriesB = [
        { name: "c", value: 10 },
        { name: "d", value: 20 },
      ];
      const { container } = render(() => (
        <ComposedChart width={500} height={300}>
          <XAxis dataKey="name" allowDuplicatedCategory={false} />
          <YAxis />
          <Tooltip />
          <Line dataKey="value" name="A" data={seriesA} />
          <Line dataKey="value" name="B" data={seriesB} />
        </ComposedChart>
      ));

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 118.75,
        clientY: 100,
      });
      expectTooltipPayload(container, "a", ["A : 1"]);
      expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(1);

      showTooltipOnCoordinate(container, composedChartMouseHoverTooltipSelector, {
        clientX: 333.75,
        clientY: 100,
      });
      expectTooltipPayload(container, "c", ["A : 3", "B : 10"]);
      expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(2);
    });
  });
});
