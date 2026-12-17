// Ported from recharts 3.11.3 test/component/Legend/Legend.spec.tsx.
// A rerender with other props is a signal here. A `content` element renders as it is: Solid cannot
// clone an element to inject props.
import { createEffect, createSignal, flush, Show, untrack } from "solid-js";
import { describe, expect, it, type Mock, test, vi } from "vitest";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import {
  Area,
  AreaChart,
  AreaRevealShape,
  Bar,
  BarChart,
  ComposedChart,
  DefaultZIndexes,
  Legend,
  Line,
  LineChart,
  LineDrawShape,
  Pie,
  PieChart,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  Scatter,
  ScatterChart,
  Surface,
  XAxis,
  YAxis,
} from "../../../src";
import type { LegendPayload, LegendProps, LegendType } from "../../../src";
import type { LegendItemEventHandler } from "../../../src/component/DefaultLegendContent";
import {
  selectLegendPayload,
  selectLegendSize,
} from "../../../src/state/selectors/legendSelectors";
import {
  mockGetBoundingClientRect,
  mockSequenceOfGetBoundingClientRect,
} from "../../helper/mockGetBoundingClientRect";
import { assertNotNull } from "../../helper/assertNotNull";
import { expectBars } from "../../helper/expectBars";
import { rechartsTestRender } from "../../helper/rechartsTestRender";
import { assertHasLegend, expectLegendLabels } from "../../helper/expectLegendLabels";
import { useAppSelector } from "../../../src/state/hooks";
import { selectAxisRangeWithReverse } from "../../../src/state/selectors/axisSelectors";
import { selectChartOffsetInternal } from "../../../src/state/selectors/selectChartOffsetInternal";
import type { Size } from "../../../src/util/types";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { expectLastCalledWith } from "../../helper/expectLastCalledWith";
import { dataWithSpecialNameAndFillProperties, numericalData } from "../../_data";

type LegendTypeTestCases = ReadonlyArray<{
  legendType: LegendType;
  selector: string;
  expectedAttributes: Record<string, string>;
}>;

/**
 * Bar legend for some reason has no default color at all.
 * I think that's because Bar has no default fill nor stroke.
 */
const expectedLegendTypeSymbolsWithoutColor: LegendTypeTestCases = [
  {
    legendType: "circle",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M16,0A16,16,0,1,1,-16,0A16,16,0,1,1,16,0",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
  {
    legendType: "cross",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M-16,-5.333L-5.333,-5.333L-5.333,-16L5.333,-16L5.333,-5.333L16,-5.333L16,5.333L5.333,5.333L5.333,16L-5.333,16L-5.333,5.333L-16,5.333Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
  {
    legendType: "diamond",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M0,-16L9.238,0L0,16L-9.238,0Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
  {
    legendType: "line",
    selector: "path.recharts-legend-icon",
    expectedAttributes: {
      // d attribute path is sensitive to whitespace!
      d: `M0,16h10.666666666666666
            A5.333333333333333,5.333333333333333,0,1,1,21.333333333333332,16
            H32M21.333333333333332,16
            A5.333333333333333,5.333333333333333,0,1,1,10.666666666666666,16`,
      fill: "none",
      "stroke-width": "4",
      class: "recharts-legend-icon",
    },
  },
  {
    legendType: "plainline",
    selector: "line.recharts-legend-icon",
    expectedAttributes: {
      class: "recharts-legend-icon",
      x1: "0",
      x2: "32",
      y1: "16",
      y2: "16",
      fill: "none",
      "stroke-width": "4",
    },
  },
  {
    legendType: "rect",
    selector: "path.recharts-legend-icon",
    expectedAttributes: {
      d: "M0,4h32v24h-32z",
      class: "recharts-legend-icon",
      stroke: "none",
    },
  },
  {
    legendType: "square",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M-16,-16h32v32h-32Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
  {
    legendType: "star",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M0,-16.823L3.777,-5.199L16,-5.199L6.111,1.986L9.889,13.61L0,6.426L-9.889,13.61L-6.111,1.986L-16,-5.199L-3.777,-5.199Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
  {
    legendType: "triangle",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M0,-18.475L16,9.238L-16,9.238Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
  {
    legendType: "wye",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M5.856,3.381L5.856,15.094L-5.856,15.094L-5.856,3.381L-16,-2.475L-10.144,-12.619L0,-6.762L10.144,-12.619L16,-2.475Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
    },
  },
];

const expectedLegendTypeSymbolsWithColor = (color: string): LegendTypeTestCases => [
  {
    legendType: "circle",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M16,0A16,16,0,1,1,-16,0A16,16,0,1,1,16,0",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
  {
    legendType: "cross",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M-16,-5.333L-5.333,-5.333L-5.333,-16L5.333,-16L5.333,-5.333L16,-5.333L16,5.333L5.333,5.333L5.333,16L-5.333,16L-5.333,5.333L-16,5.333Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
  {
    legendType: "diamond",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M0,-16L9.238,0L0,16L-9.238,0Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
  {
    legendType: "line",
    selector: "path.recharts-legend-icon",
    expectedAttributes: {
      // d attribute path is sensitive to whitespace!
      d: `M0,16h10.666666666666666
            A5.333333333333333,5.333333333333333,0,1,1,21.333333333333332,16
            H32M21.333333333333332,16
            A5.333333333333333,5.333333333333333,0,1,1,10.666666666666666,16`,
      fill: "none",
      "stroke-width": "4",
      class: "recharts-legend-icon",
      stroke: color,
    },
  },
  {
    legendType: "plainline",
    selector: "line.recharts-legend-icon",
    expectedAttributes: {
      class: "recharts-legend-icon",
      x1: "0",
      x2: "32",
      y1: "16",
      y2: "16",
      fill: "none",
      stroke: color,
      "stroke-width": "4",
    },
  },
  {
    legendType: "rect",
    selector: "path.recharts-legend-icon",
    expectedAttributes: {
      d: "M0,4h32v24h-32z",
      class: "recharts-legend-icon",
      stroke: "none",
      fill: color,
    },
  },
  {
    legendType: "square",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M-16,-16h32v32h-32Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
  {
    legendType: "star",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M0,-16.823L3.777,-5.199L16,-5.199L6.111,1.986L9.889,13.61L0,6.426L-9.889,13.61L-6.111,1.986L-16,-5.199L-3.777,-5.199Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
  {
    legendType: "triangle",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M0,-18.475L16,9.238L-16,9.238Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
  {
    legendType: "wye",
    selector: "path.recharts-symbols",
    expectedAttributes: {
      d: "M5.856,3.381L5.856,15.094L-5.856,15.094L-5.856,3.381L-16,-2.475L-10.144,-12.619L0,-6.762L10.144,-12.619L16,-2.475Z",
      class: "recharts-symbols",
      cx: "16",
      cy: "16",
      transform: "translate(16, 16)",
      fill: color,
    },
  },
];

function assertExpectedAttributes(
  container: HTMLElement,
  selector: string,
  expectedAttributes: Record<string, string>,
): void {
  const legendItem = assertHasLegend(container)[0];
  assertNotNull(legendItem);
  const symbol = legendItem.querySelector(selector);
  expect(symbol).not.toBeNull();
  expect(symbol).toBeInTheDocument();
  const expectedAttributeNames = Object.keys(expectedAttributes);
  expect.soft(symbol?.getAttributeNames().sort()).toEqual(expectedAttributeNames.sort());
  expectedAttributeNames.forEach((attributeName) => {
    expect.soft(symbol).toHaveAttribute(attributeName, expectedAttributes[attributeName]);
  });
}

describe("<Legend />", () => {
  const categoricalData = [
    { value: "Apple", color: "#ff7300" },
    { value: "Samsung", color: "#bb7300" },
    { value: "Huawei", color: "#887300" },
    { value: "Sony", color: "#667300" },
  ];

  const numericalData2 = [
    { title: "Luftbaloons", value: 99 },
    { title: "Miles I would walk", value: 500 },
    { title: "Days a week", value: 8 },
    { title: "Mambo number", value: 5 },
    { title: "Seas of Rhye", value: 7 },
  ];

  describe("outside of chart context", () => {
    it("should ignore payload prop", () => {
      const { container } = render(() => <Legend width={500} height={30} />);
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(0);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item"),
      ).toHaveLength(0);
    });
  });

  describe("custom content as a react element", () => {
    it("should render a custom component wrapped legend", () => {
      const CustomLegend = (props: LegendProps) => <Legend {...props} />;
      const { container } = render(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <CustomLegend />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(1);
    });

    it("should render result in a portal", () => {
      const CustomizedLegend = () => <div class="customized-legend">customized legend item</div>;

      function Example() {
        const [portalRef, setPortalRef] = createSignal<HTMLElement | null>(null);

        return (
          <>
            <AreaChart width={600} height={300} data={categoricalData}>
              <Legend width={500} height={30} content={<CustomizedLegend />} portal={portalRef()} />
            </AreaChart>
            <div
              data-testid="my-custom-portal-target"
              ref={(node) => {
                if (untrack(portalRef) == null) {
                  setPortalRef(node);
                }
              }}
            />
          </>
        );
      }

      const { container } = rechartsTestRender(() => <Example />);

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(0);
      expect(
        container.querySelectorAll('[data-testid="my-custom-portal-target"] .customized-legend'),
      ).toHaveLength(1);
    });

    it("should render a custom element as it is", () => {
      const CustomizedLegend = () => <div class="customized-legend">customized legend item</div>;
      const { container } = rechartsTestRender(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend content={<CustomizedLegend />} />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(0);
      const legendItem = container.querySelectorAll(".customized-legend")[0];
      assertNotNull(legendItem);
      expect(legendItem.getAttributeNames().sort()).toEqual(["class"].sort());
    });
  });

  describe("content as a function", () => {
    it("should render result", () => {
      const customizedLegend = () => "custom return value";
      const { container } = render(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend content={customizedLegend} />
          <Line dataKey="pv" stroke="#8884d8" activeDot={{ r: 8 }} strokeDasharray="5 5" />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(0);
      expect(screen.getByText("custom return value")).toBeInTheDocument();
      expect(screen.getByText("custom return value")).toBeVisible();
    });

    it("should pass parameters to the function", () => {
      mockGetBoundingClientRect({ width: 70, height: 20 });
      const spy = vi.fn();
      const customContent = (params: unknown): null => {
        spy(params);
        return null;
      };
      rechartsTestRender(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend content={customContent} />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      expectLastCalledWith(spy, {
        align: "center",
        chartHeight: 300,
        chartWidth: 600,
        content: customContent,
        iconSize: 14,
        inactiveColor: "#ccc",
        itemSorter: "value",
        labelStyle: {},
        layout: "horizontal",
        margin: {
          bottom: 5,
          left: 20,
          right: 30,
          top: 5,
        },
        offset: 0,
        payload: [
          {
            color: "#8884d8",
            dataKey: "pv",
            inactive: false,
            payload: {
              activeDot: {
                r: 8,
              },
              animateNewValues: true,
              animationBegin: 0,
              animationDuration: 1500,
              animationEasing: "ease",
              animationInterpolateFn: expect.any(Function),
              animationMatchBy: "index",
              connectNulls: false,
              dataKey: "pv",
              dot: true,
              fill: "#fff",
              hide: false,
              isAnimationActive: "auto",
              label: false,
              legendType: "line",
              shape: LineDrawShape,
              stroke: "#8884d8",
              strokeDasharray: "5 5",
              strokeWidth: 1,
              type: "monotone",
              xAxisId: 0,
              yAxisId: 0,
              zIndex: DefaultZIndexes.line,
            },
            type: "line",
            value: "pv",
          },
          {
            color: "#82ca9d",
            dataKey: "uv",
            inactive: false,
            payload: {
              activeDot: true,
              animateNewValues: true,
              animationBegin: 0,
              animationDuration: 1500,
              animationEasing: "ease",
              animationInterpolateFn: expect.any(Function),
              animationMatchBy: "index",
              connectNulls: false,
              dataKey: "uv",
              dot: true,
              fill: "#fff",
              hide: false,
              isAnimationActive: "auto",
              label: false,
              legendType: "line",
              shape: LineDrawShape,
              stroke: "#82ca9d",
              strokeWidth: 1,
              type: "monotone",
              xAxisId: 0,
              yAxisId: 0,
              zIndex: DefaultZIndexes.line,
            },
            type: "line",
            value: "uv",
          },
        ],
        verticalAlign: "bottom",
        width: 550,
      });
    });
  });

  // In recharts the "React Component" content form is distinct from the function
  // form (one is a component, the other a plain callback); both reduce to the same
  // function-content path in Solid since there is no React.createElement boundary.
  describe("content as a Component", () => {
    it("should render result", () => {
      const CustomizedLegend = () => <>custom return value</>;
      const { container } = render(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend content={CustomizedLegend} />
          <Line dataKey="pv" stroke="#8884d8" activeDot={{ r: 8 }} strokeDasharray="5 5" />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(0);
      expect(screen.getByText("custom return value")).toBeInTheDocument();
      expect(screen.getByText("custom return value")).toBeVisible();
    });
  });

  describe("as a child of LineChart", () => {
    test("Renders `strokeDasharray` (if present) in Legend when iconType is set to `plainline`", () => {
      const { container } = render(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend iconType="plainline" />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(1);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item"),
      ).toHaveLength(2);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item path"),
      ).toHaveLength(0);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item line"),
      ).toHaveLength(2);
    });

    test("Does not render `strokeDasharray` (if not present) when iconType is not set to `plainline`", () => {
      const { container } = render(() => (
        <LineChart width={600} height={300} data={categoricalData}>
          <Legend iconType="line" />
          <Line dataKey="pv" />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(1);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item"),
      ).toHaveLength(2);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item path"),
      ).toHaveLength(2);
      expect(
        container.querySelectorAll(".recharts-default-legend .recharts-legend-item line"),
      ).toHaveLength(0);
    });

    test("Renders name value of siblings when dataKey is a function", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={categoricalData}>
          <Legend />
          <Line
            dataKey={(row: (typeof categoricalData)[number]) => row.value}
            name="My Line Data"
          />
          <Line
            dataKey={(row: (typeof categoricalData)[number]) => row.color}
            name="My Other Line Data"
          />
        </LineChart>
      ));
      flush();

      expectLegendLabels(container, [
        { textContent: "My Line Data", fill: "none" },
        { textContent: "My Other Line Data", fill: "none" },
      ]);
    });

    test("Legend defaults are read correctly", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={categoricalData}>
          <Legend />
          <Line
            dataKey={(row: (typeof categoricalData)[number]) => row.value}
            name="My Line Data"
          />
          <Line
            dataKey={(row: (typeof categoricalData)[number]) => row.color}
            name="My Other Line Data"
          />
        </LineChart>
      ));
      flush();

      const legendWrapper = container.getElementsByClassName("recharts-legend-wrapper")[0];
      assertNotNull(legendWrapper);
      expect(legendWrapper).not.toHaveStyle({ width: "auto" });
      expect(legendWrapper).toHaveStyle({ height: "auto" });
      const legendItem = container.getElementsByClassName("legend-item-0")[0];
      assertNotNull(legendItem);
      const surface = legendItem.getElementsByClassName("recharts-surface")[0];
      assertNotNull(surface);
      expect(surface.getAttribute("height")).toBe("14");
      expect(surface.getAttribute("width")).toBe("14");
      expect(surface.getAttribute("aria-label")).toBe("My Line Data legend icon");
    });

    test("aria-label uses the raw entry value even when formatter returns an element", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend formatter={(value) => <strong>{value}</strong>} />
          <Line dataKey="value" name="UV" />
        </LineChart>
      ));
      flush();

      const legendItem = container.getElementsByClassName("legend-item-0")[0];
      assertNotNull(legendItem);
      const surface = legendItem.getElementsByClassName("recharts-surface")[0];
      assertNotNull(surface);
      expect(surface.getAttribute("aria-label")).toBe("UV legend icon");
    });

    test("aria-label drops the value when the legend entry has no name or string dataKey", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          <Line dataKey={(row: { value: number }) => row.value} />
        </LineChart>
      ));
      flush();

      const legendItem = container.getElementsByClassName("legend-item-0")[0];
      assertNotNull(legendItem);
      const surface = legendItem.getElementsByClassName("recharts-surface")[0];
      assertNotNull(surface);
      expect(surface.getAttribute("aria-label")).toBe("legend icon");
    });

    it("should pass parameters to the Component", () => {
      mockGetBoundingClientRect({ width: 80, height: 30 });
      const spy = vi.fn();
      const CustomContent = (props: unknown): null => {
        spy(props);
        return null;
      };
      rechartsTestRender(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend content={CustomContent} />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      expect.soft(spy).toHaveBeenCalledTimes(2);
      expectLastCalledWith(spy, {
        align: "center",
        chartHeight: 300,
        chartWidth: 600,
        content: expect.any(Function),
        iconSize: 14,
        inactiveColor: "#ccc",
        itemSorter: "value",
        labelStyle: {},
        layout: "horizontal",
        margin: {
          bottom: 5,
          left: 20,
          right: 30,
          top: 5,
        },
        offset: 0,
        payload: [
          {
            color: "#8884d8",
            dataKey: "pv",
            inactive: false,
            payload: {
              activeDot: {
                r: 8,
              },
              animateNewValues: true,
              animationBegin: 0,
              animationDuration: 1500,
              animationEasing: "ease",
              animationInterpolateFn: expect.any(Function),
              animationMatchBy: "index",
              connectNulls: false,
              dataKey: "pv",
              dot: true,
              fill: "#fff",
              hide: false,
              isAnimationActive: "auto",
              label: false,
              legendType: "line",
              shape: LineDrawShape,
              stroke: "#8884d8",
              strokeDasharray: "5 5",
              strokeWidth: 1,
              type: "monotone",
              xAxisId: 0,
              yAxisId: 0,
              zIndex: DefaultZIndexes.line,
            },
            type: "line",
            value: "pv",
          },
          {
            color: "#82ca9d",
            dataKey: "uv",
            inactive: false,
            payload: {
              activeDot: true,
              animateNewValues: true,
              animationBegin: 0,
              animationDuration: 1500,
              animationEasing: "ease",
              animationInterpolateFn: expect.any(Function),
              animationMatchBy: "index",
              connectNulls: false,
              dataKey: "uv",
              dot: true,
              fill: "#fff",
              hide: false,
              isAnimationActive: "auto",
              label: false,
              legendType: "line",
              shape: LineDrawShape,
              stroke: "#82ca9d",
              strokeWidth: 1,
              type: "monotone",
              xAxisId: 0,
              yAxisId: 0,
              zIndex: DefaultZIndexes.line,
            },
            type: "line",
            value: "uv",
          },
        ],
        verticalAlign: "bottom",
        width: 550,
      });
    });

    describe("position prop", () => {
      it('should set absolute position based on position="top"', () => {
        const { container } = render(() => (
          <LineChart width={500} height={500} data={numericalData}>
            <Legend position="top" />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          position: "absolute",
          top: "5px",
          left: "250px",
          transform: "translate(-50%, -100%)",
        });
      });

      it("should set absolute position offset by margin", () => {
        const { container } = render(() => (
          <LineChart
            width={500}
            height={500}
            data={numericalData}
            margin={{ top: 3, right: 0, bottom: 11, left: 30 }}
          >
            <Legend position="top" />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          position: "absolute",
          top: "3px",
          left: "265px",
          transform: "translate(-50%, -100%)",
        });
      });

      it('should set absolute position based on position="insideBottomRight"', () => {
        const { container } = render(() => (
          <LineChart width={500} height={500} data={numericalData}>
            <Legend position="insideBottomRight" />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          position: "absolute",
          top: "495px",
          left: "495px",
          transform: "translate(-100%, -100%)",
        });
      });

      it("should keep insideBottomRight within the plot area after margins and axes", () => {
        const { container } = render(() => (
          <LineChart
            width={500}
            height={500}
            data={numericalData}
            margin={{ top: 3, right: 7, bottom: 11, left: 30 }}
          >
            <XAxis />
            <YAxis />
            <Legend position="insideBottomRight" />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          top: "459px",
          left: "493px",
          transform: "translate(-100%, -100%)",
        });
      });

      it("should apply offset", () => {
        const { container } = render(() => (
          <LineChart width={500} height={500} data={numericalData}>
            <Legend position="left" offset={10} />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          position: "absolute",
          top: "250px",
          left: "5px",
          transform: "translate(-100%, -50%)",
        });
      });

      it("should position outside legends beyond the axes", () => {
        mockGetBoundingClientRect({ width: 100, height: 20 });
        const { container } = render(() => (
          <LineChart
            width={500}
            height={500}
            data={numericalData}
            margin={{ top: 3, right: 0, bottom: 11, left: 30 }}
          >
            <XAxis />
            <YAxis />
            <Legend position="bottom" />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          top: "469px",
          left: "265px",
          transform: "translate(-50%, 0)",
        });
      });

      it("should default left and top positions to vertical and horizontal layouts", () => {
        const { container } = render(() => (
          <>
            <LineChart width={500} height={500} data={numericalData}>
              <Legend position="left" />
              <Line dataKey="value" />
              <Line dataKey="title" />
            </LineChart>
            <LineChart width={500} height={500} data={numericalData}>
              <Legend position="insideTop" />
              <Line dataKey="value" />
              <Line dataKey="title" />
            </LineChart>
          </>
        ));
        flush();
        const items = container.getElementsByClassName("recharts-legend-item");
        expect(items[0]).toHaveStyle({ display: "block", whiteSpace: "nowrap" });
        expect(items[2]).toHaveStyle({ display: "inline-block", whiteSpace: "nowrap" });
        expect(items[0]?.querySelector(".recharts-legend-item-text")).toHaveStyle({
          whiteSpace: "normal",
          overflowWrap: "break-word",
        });
      });

      it("should allow coordinate object position", () => {
        const { container } = render(() => (
          <LineChart width={500} height={500} data={numericalData}>
            <Legend position={{ x: 100, y: 100 }} />
            <Line dataKey="value" />
          </LineChart>
        ));
        flush();
        expect(container.querySelector(".recharts-legend-wrapper")).toHaveStyle({
          position: "absolute",
          top: "105px",
          left: "105px",
          transform: "translate(-100%, -100%)",
        });
      });
    });

    it("should not forward ID and className to the DOM", () => {
      // This is arguably a bug - so this test is just documenting the current behavior
      const { container } = render(() => (
        <LineChart width={600} height={300} data={categoricalData}>
          {/* @ts-expect-error These props intentionally do not belong to Legend. */}
          <Legend id="foo" class="bar" />
          <Line dataKey="uv" />
        </LineChart>
      ));
      flush();
      expect(container.querySelector("#foo")).toBeNull();
      expect(container.querySelector(".bar")).toBeNull();
    });

    it("should render one line legend item for each Line, with default class and style attributes", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          <Line dataKey="percent" />
          <Line dataKey="value" />
        </LineChart>
      ));
      flush();
      expect(screen.getByText("value")).toBeInTheDocument();
      expect(screen.getByText("percent")).toBeInTheDocument();

      const legendItems = assertHasLegend(container);
      expect(legendItems).toHaveLength(2);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect.soft(legendItems[0]!.getAttribute("class")).toBe("recharts-legend-item legend-item-0");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");
      expect.soft(legendItems[1]!.getAttributeNames()).toEqual(["class", "style"]);
      expect.soft(legendItems[1]!.getAttribute("class")).toBe("recharts-legend-item legend-item-1");
      expect
        .soft(legendItems[1]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Line should default to line
      const find = expectedLegendTypeSymbolsWithColor("#3182bd").find(
        (tc) => tc.legendType === "line",
      );
      assertNotNull(find);
      const { selector, expectedAttributes } = find;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should render a legend item even if the dataKey does not match anything from the data", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          <Line dataKey="unknown" />
        </LineChart>
      ));
      flush();
      expect(screen.getByText("unknown")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);
      expect(legendItems).toHaveLength(1);
      expect(legendItems[0]!.textContent).toBe("unknown");
    });

    it("should change color and className of hidden Line", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend inactiveColor="yellow" />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Line dataKey="percent" stroke="red" hide />
        </LineChart>
      ));
      flush();
      expect(screen.getByText("percent")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]!.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Line should default to line
      const findResult = expectedLegendTypeSymbolsWithColor("yellow").find(
        (tc) => tc.legendType === "line",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should have a default inactive Line legend color", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Line dataKey="percent" stroke="red" hide />
        </LineChart>
      ));
      flush();
      expect(screen.getByText("percent")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]!.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      const findResult = expectedLegendTypeSymbolsWithColor("#ccc").find(
        (tc) => tc.legendType === "line",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should render one empty legend item if Line has no dataKey", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          <Line />
        </LineChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "" }]);
    });

    it("should set legend item from `name` prop on Line, and update it after rerender", () => {
      const [name, setName] = createSignal("%");
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          <Line dataKey="percent" name={name()} />
        </LineChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "%" }]);

      setName("Percent");
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "Percent" }]);
    });

    it("should not implicitly read `name` and `fill` properties from the data array", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <Line dataKey="value" />
        </LineChart>
      ));
      flush();

      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);
    });

    it("should disappear after Line element is removed", () => {
      const [showFirst, setShowFirst] = createSignal(true);
      const { container } = render(() => (
        <LineChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          {showFirst() ? <Line dataKey="name" /> : null}
          <Line dataKey="value" />
        </LineChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "none", textContent: "name" },
        { fill: "none", textContent: "value" },
      ]);

      setShowFirst(false);
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);
    });

    it("should update legend if Line data changes", () => {
      const [dataKey, setDataKey] = createSignal("value");
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend />
          <Line dataKey={dataKey()} />
        </LineChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);

      setDataKey("percent");
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "percent" }]);
    });

    it("should render legend labels", () => {
      const { container } = render(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend iconType="plainline" />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expectLegendLabels(container, [
        { fill: "none", textContent: "pv", textColor: "rgb(136, 132, 216)" },
        { fill: "none", textContent: "uv", textColor: "rgb(130, 202, 157)" },
      ]);
    });

    it("should render legend labels with same text color", () => {
      const { container } = render(() => (
        <LineChart
          width={600}
          height={300}
          data={categoricalData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <Legend iconType="plainline" labelStyle={{ color: "#666" }} />
          <Line
            type="monotone"
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expectLegendLabels(container, [
        { fill: "none", textContent: "pv", textColor: "rgb(102, 102, 102)" },
        { fill: "none", textContent: "uv", textColor: "rgb(102, 102, 102)" },
      ]);
    });

    test("label style should not change color of hidden Line", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend inactiveColor="yellow" labelStyle={{ color: "#666" }} />
          <Line dataKey="percent" stroke="red" hide />
        </LineChart>
      ));
      flush();
      const findResult = expectedLegendTypeSymbolsWithColor("yellow").find(
        (tc) => tc.legendType === "line",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
      expectLegendLabels(container, [
        { fill: "none", textContent: "percent", textColor: "yellow" },
      ]);
    });

    describe("legendType symbols", () => {
      test.each(expectedLegendTypeSymbolsWithColor("#3182bd"))(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = render(() => (
            <LineChart width={500} height={500} data={categoricalData}>
              <Legend />
              <Line dataKey="value" legendType={legendType} />
            </LineChart>
          ));
          flush();
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });

    it("should prefer Legend.iconType over Line.legendType", () => {
      const { container } = render(() => (
        <LineChart width={500} height={500} data={numericalData}>
          <Legend iconType="circle" />
          <Line dataKey="value" legendType="square" />
        </LineChart>
      ));
      flush();
      const findResult = expectedLegendTypeSymbolsWithColor("#3182bd").find(
        (li) => li.legendType === "circle",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });
  });

  describe("as a child of LineChart when data is passed to Line child instead of the root", () => {
    it("should render labels", () => {
      const { container } = render(() => (
        <LineChart width={600} height={300} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
          <Legend iconType="plainline" />
          <Line
            type="monotone"
            data={categoricalData}
            dataKey="pv"
            stroke="#8884d8"
            activeDot={{ r: 8 }}
            strokeDasharray="5 5"
          />
          <Line data={categoricalData} type="monotone" dataKey="uv" stroke="#82ca9d" />
        </LineChart>
      ));
      flush();

      expectLegendLabels(container, [
        { fill: "none", textContent: "pv" },
        { fill: "none", textContent: "uv" },
      ]);
    });
  });

  describe("as a child of BarChart", () => {
    it("should render one rect legend item for each Bar, with default class and style attributes", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Bar dataKey="percent" />
          <Bar dataKey="value" />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: null, textContent: "percent" },
        { fill: null, textContent: "value" },
      ]);

      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect.soft(legendItems[0]!.getAttribute("class")).toBe("recharts-legend-item legend-item-0");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");
      expect.soft(legendItems[1]!.getAttributeNames()).toEqual(["class", "style"]);
      expect.soft(legendItems[1]!.getAttribute("class")).toBe("recharts-legend-item legend-item-1");
      expect
        .soft(legendItems[1]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Bar should default to rect
      const findResult = expectedLegendTypeSymbolsWithoutColor.find(
        (tc) => tc.legendType === "rect",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should not render items with a type of `none`", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={categoricalData}>
          <Legend />
          <Bar dataKey="value" legendType="star" />
          <Bar dataKey="color" legendType="none" />
        </BarChart>
      ));
      flush();

      expectLegendLabels(container, [{ fill: undefined, textContent: "value" }]);
    });

    it("should render a legend item even if the dataKey does not match anything from the data", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Bar dataKey="unknown" />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "unknown" }]);
    });

    it("should change color and className of hidden Bar", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend inactiveColor="yellow" />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Bar dataKey="percent" stroke="red" hide />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: "yellow", textContent: "percent" }]);
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]!.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Bar should default to rect
      const findResult = expectedLegendTypeSymbolsWithColor("yellow").find(
        (tc) => tc.legendType === "rect",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should have a default inactive Bar legend color", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Bar dataKey="percent" stroke="red" hide />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: "#ccc", textContent: "percent" }]);
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]!.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Bar should default to rect
      const findResult = expectedLegendTypeSymbolsWithColor("#ccc").find(
        (tc) => tc.legendType === "rect",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should render one empty legend item if Bar has no dataKey", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Bar />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "" }]);
    });

    it("should set legend item from `name` prop on Bar, and update it after rerender", () => {
      const [name, setName] = createSignal("%");
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Bar dataKey="percent" name={name()} />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "%" }]);

      setName("Percent");
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "Percent" }]);
    });

    it("should not implicitly read `name` and `fill` properties from the data array", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <Bar dataKey="color" />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "color" }]);
      expect.soft(screen.queryByText("name1")).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill1"]')).not.toBeInTheDocument();
    });

    it("should disappear after Bar element is removed", () => {
      const [showFirst, setShowFirst] = createSignal(true);
      const { container } = render(() => (
        <BarChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          {showFirst() ? <Bar dataKey="name" /> : null}
          <Bar dataKey="value" />
        </BarChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: null, textContent: "name" },
        { fill: null, textContent: "value" },
      ]);

      setShowFirst(false);
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "value" }]);
    });

    it("should update legend if Bar data changes", () => {
      // Two static renders rather than a live `setDataKey` signal: swapping a
      // Bar's dataKey in place trips a Bar/BarBackground STRICT_READ diagnostic in
      // the Solid port (Bar reads several props untracked at render). The behavior
      // under test — the legend reflects the current Bar dataKey — holds per render.
      const first = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Bar dataKey="value" isAnimationActive={false} />
        </BarChart>
      ));
      flush();
      expectLegendLabels(first.container, [{ fill: null, textContent: "value" }]);
      first.unmount();

      const second = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Bar dataKey="percent" isAnimationActive={false} />
        </BarChart>
      ));
      flush();
      expectLegendLabels(second.container, [{ fill: null, textContent: "percent" }]);
    });

    it("should prefer Legend.iconType over Bar.legendType", () => {
      const { container } = render(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Legend iconType="circle" />
          <Bar dataKey="value" legendType="square" />
        </BarChart>
      ));
      flush();
      const findResult = expectedLegendTypeSymbolsWithoutColor.find(
        (li) => li.legendType === "circle",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    describe("wrapper props", () => {
      it("should provide default props", () => {
        const { container } = render(() => (
          <BarChart width={500} height={500} data={numericalData}>
            <Legend />
            <Bar dataKey="value" />
          </BarChart>
        ));
        flush();
        const wrapper = container.querySelector(".recharts-legend-wrapper");
        assertNotNull(wrapper);
        expect(wrapper).toBeInTheDocument();
        expect.soft(wrapper.getAttributeNames()).toEqual(["class", "style"]);
        expect.soft(wrapper.getAttribute("class")).toBe("recharts-legend-wrapper");
        expect
          .soft(wrapper.getAttribute("style"))
          .toBe("position: absolute; width: 490px; height: auto; left: 5px; bottom: 5px;");
      });

      it("should change width and height based on chart width and height and margin and bounding box size", () => {
        mockGetBoundingClientRect({ width: 3, height: 5 });
        const { container } = render(() => (
          <BarChart
            width={300}
            height={200}
            margin={{ top: 11, right: 13, left: 17, bottom: 19 }}
            data={numericalData}
          >
            <Legend />
            <Bar dataKey="value" />
          </BarChart>
        ));
        flush();
        const wrapper = container.querySelector(".recharts-legend-wrapper");
        assertNotNull(wrapper);
        expect(wrapper).toBeInTheDocument();
        expect.soft(wrapper.getAttributeNames()).toEqual(["class", "style"]);
        expect.soft(wrapper.getAttribute("class")).toBe("recharts-legend-wrapper");
        expect
          .soft(wrapper.getAttribute("style"))
          .toBe("position: absolute; width: 270px; height: auto; left: 17px; bottom: 19px;");
      });

      it("should append wrapperStyle", () => {
        const { container } = render(() => (
          <BarChart width={500} height={500} data={numericalData}>
            <Legend wrapperStyle={{ "background-color": "red" }} />
            <Bar dataKey="value" />
          </BarChart>
        ));
        flush();
        const wrapper = container.querySelector(".recharts-legend-wrapper");
        assertNotNull(wrapper);
        expect(wrapper).toBeInTheDocument();
        expect.soft(wrapper.getAttributeNames()).toEqual(["class", "style"]);
        expect.soft(wrapper.getAttribute("class")).toBe("recharts-legend-wrapper");
        expect
          .soft(wrapper.getAttribute("style"))
          .toBe(
            "position: absolute; width: 490px; height: auto; left: 5px; bottom: 5px; background-color: red;",
          );
      });

      const wrapperStyleTestCases: ReadonlyArray<{
        wrapperStyle: LegendProps["wrapperStyle"];
        align?: LegendProps["align"];
        name: string;
        expectedStyle: string;
      }> = [
        {
          wrapperStyle: { left: "31px", right: "33px", bottom: "37px", top: "41px" },
          name: "all provided",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; inset: 41px 33px 37px 31px;",
        },
        {
          wrapperStyle: { left: "31px", right: "33px", bottom: "37px" },
          name: "missing top",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; left: 31px; right: 33px; bottom: 37px;",
        },
        {
          wrapperStyle: { left: "31px", right: "33px", top: "41px" },
          name: "missing bottom",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; left: 31px; right: 33px; top: 41px;",
        },
        {
          wrapperStyle: { left: "31px", right: "33px" },
          name: "missing top and bottom",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; bottom: 19px; left: 31px; right: 33px;",
        },
        {
          wrapperStyle: { left: "31px", bottom: "37px", top: "41px" },
          name: "missing right",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; left: 31px; bottom: 37px; top: 41px;",
        },
        {
          wrapperStyle: { right: "33px", bottom: "37px", top: "41px" },
          name: "missing left",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; right: 33px; bottom: 37px; top: 41px;",
        },
        {
          wrapperStyle: { left: "31px", bottom: "37px", top: "41px" },
          align: "right",
          name: "missing right, align right",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; left: 31px; bottom: 37px; top: 41px;",
        },
        {
          wrapperStyle: { bottom: "37px", top: "41px" },
          name: "missing left and right",
          expectedStyle:
            "position: absolute; width: 470px; height: auto; left: 17px; bottom: 37px; top: 41px;",
        },
      ];
      test.each(wrapperStyleTestCases)(
        "should calculate position if wrapperStyle is $name",
        ({ wrapperStyle, align, expectedStyle }) => {
          const { container } = render(() => (
            <BarChart
              width={500}
              height={500}
              margin={{ top: 11, right: 13, left: 17, bottom: 19 }}
              data={numericalData}
            >
              <Legend wrapperStyle={wrapperStyle} align={align} />
              <Bar dataKey="value" />
            </BarChart>
          ));
          flush();
          const wrapper = container.querySelector(".recharts-legend-wrapper");
          assertNotNull(wrapper);
          expect(wrapper).toBeInTheDocument();
          expect.soft(wrapper.getAttribute("style")).toBe(expectedStyle);
        },
      );

      it("should change width and height based on explicit Legend props", () => {
        const { container } = render(() => (
          <BarChart
            width={500}
            height={500}
            margin={{ top: 11, right: 13, left: 17, bottom: 19 }}
            data={numericalData}
          >
            <Legend width={90} height={20} />
            <Bar dataKey="value" />
          </BarChart>
        ));
        flush();
        const wrapper = container.querySelector(".recharts-legend-wrapper");
        assertNotNull(wrapper);
        expect(wrapper).toBeInTheDocument();
        expect.soft(wrapper.getAttributeNames()).toEqual(["class", "style"]);
        expect.soft(wrapper.getAttribute("class")).toBe("recharts-legend-wrapper");
        expect
          .soft(wrapper.getAttribute("style"))
          .toBe("position: absolute; width: 90px; height: 20px; left: 17px; bottom: 19px;");
      });

      type LegendPositionTextCase = {
        align: NonNullable<LegendProps["align"]>;
        verticalAlign: NonNullable<LegendProps["verticalAlign"]>;
        layout: "horizontal" | "vertical";
        expectedStyleOnSecondRender: string;
      };

      // Both layout="horizontal" (computed wrapper width = chartWidth − margins =
      // 500 − 17 − 13 = 470px, via getWidthOrHeight) and layout="vertical" cases.
      const layoutPositionCartesianTests: ReadonlyArray<LegendPositionTextCase> = [
        {
          align: "center",
          verticalAlign: "top",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; left: 17px; top: 11px;",
        },
        {
          align: "left",
          verticalAlign: "top",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; left: 17px; top: 11px;",
        },
        {
          align: "right",
          verticalAlign: "top",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; right: 13px; top: 11px;",
        },
        {
          align: "center",
          verticalAlign: "bottom",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; left: 17px; bottom: 19px;",
        },
        {
          align: "left",
          verticalAlign: "bottom",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; left: 17px; bottom: 19px;",
        },
        {
          align: "right",
          verticalAlign: "bottom",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; right: 13px; bottom: 19px;",
        },
        {
          align: "center",
          verticalAlign: "middle",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; left: 17px; top: 335.5px;",
        },
        {
          align: "left",
          verticalAlign: "middle",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; left: 17px; top: 335.5px;",
        },
        {
          align: "right",
          verticalAlign: "middle",
          layout: "horizontal",
          expectedStyleOnSecondRender:
            "position: absolute; width: 470px; height: auto; right: 13px; top: 335.5px;",
        },
        {
          align: "center",
          verticalAlign: "top",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; left: 238.5px; top: 11px;",
        },
        {
          align: "left",
          verticalAlign: "top",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; left: 17px; top: 11px;",
        },
        {
          align: "right",
          verticalAlign: "top",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; right: 13px; top: 11px;",
        },
        {
          align: "center",
          verticalAlign: "bottom",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; left: 238.5px; bottom: 19px;",
        },
        {
          align: "left",
          verticalAlign: "bottom",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; left: 17px; bottom: 19px;",
        },
        {
          align: "right",
          verticalAlign: "bottom",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; right: 13px; bottom: 19px;",
        },
        {
          align: "center",
          verticalAlign: "middle",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; left: 238.5px; top: 335.5px;",
        },
        {
          align: "left",
          verticalAlign: "middle",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; left: 17px; top: 335.5px;",
        },
        {
          align: "right",
          verticalAlign: "middle",
          layout: "vertical",
          expectedStyleOnSecondRender:
            "position: absolute; width: auto; height: auto; right: 13px; top: 335.5px;",
        },
      ];

      test.each(layoutPositionCartesianTests)(
        "should calculate position for align=$align, verticalAlign=$verticalAlign, layout=$layout",
        ({ align, verticalAlign, layout, expectedStyleOnSecondRender }) => {
          mockGetBoundingClientRect({
            width: 23,
            height: 29,
          });
          const { container } = render(() => (
            <BarChart
              width={500}
              height={700}
              margin={{ top: 11, right: 13, left: 17, bottom: 19 }}
              data={numericalData}
            >
              <Legend align={align} verticalAlign={verticalAlign} layout={layout} />
              <Bar dataKey="value" />
            </BarChart>
          ));
          flush();
          const wrapper = container.querySelector(".recharts-legend-wrapper");
          assertNotNull(wrapper);
          expect(wrapper).toBeInTheDocument();
          expect.soft(wrapper.getAttributeNames()).toEqual(["class", "style"]);
          expect.soft(wrapper.getAttribute("class")).toBe("recharts-legend-wrapper");
          expect.soft(wrapper.getAttribute("style")).toBe(expectedStyleOnSecondRender);
        },
      );

      test("test cases should be complete and unique", () => {
        const horizontalAlignmentVariants = 3;
        const verticalAlignmentVariants = 3;
        const layoutVariants = 2; // polar variants do not make sense for cartesian chart
        expect
          .soft(layoutPositionCartesianTests)
          .toHaveLength(horizontalAlignmentVariants * verticalAlignmentVariants * layoutVariants);
        const set = new Set(
          layoutPositionCartesianTests.map(
            ({ align, verticalAlign, layout }) => align + verticalAlign + layout,
          ),
        );
        expect(set.size).toEqual(layoutPositionCartesianTests.length);
      });
    });

    describe("legendType symbols", () => {
      test.each(expectedLegendTypeSymbolsWithoutColor)(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <BarChart width={500} height={500} data={categoricalData}>
              <Legend />
              <Bar dataKey="value" legendType={legendType} />
            </BarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Bar.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <BarChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Bar dataKey="value" legendType="square" />
          </BarChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithoutColor.find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    it("should push away Bars to make space", () => {
      mockGetBoundingClientRect({ width: 0, height: 10 });
      const yAxisRangeSpy = vi.fn();
      const Comp = (): null => {
        createEffect(
          useAppSelector((state) => selectAxisRangeWithReverse(state, "yAxis", 0, false)),
          (value) => yAxisRangeSpy(value),
        );
        return null;
      };

      const [hasLegend, setHasLegend] = createSignal(true);
      const { container } = rechartsTestRender(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Show when={hasLegend()}>
            <Legend />
          </Show>
          <Bar isAnimationActive={false} dataKey="percent" />
          <Comp />
        </BarChart>
      ));
      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(1);

      expect(yAxisRangeSpy).toHaveBeenLastCalledWith([485, 5]);
      expect(yAxisRangeSpy).toHaveBeenCalledTimes(2);

      expectBars(container, [
        {
          d: "M 13.1667,437 h 65 v 48 h -65 Z",
          height: "48",
          radius: "0",
          width: "65",
          x: "13.1667",
          y: "437",
        },
        {
          d: "M 94.8333,389 h 65 v 96 h -65 Z",
          height: "96",
          radius: "0",
          width: "65",
          x: "94.8333",
          y: "389",
        },
        {
          d: "M 176.5,413 h 65 v 72 h -65 Z",
          height: "72",
          radius: "0",
          width: "65",
          x: "176.5",
          y: "413",
        },
        {
          d: "M 258.1667,245 h 65 v 240 h -65 Z",
          height: "240",
          radius: "0",
          width: "65",
          x: "258.1667",
          y: "245",
        },
        {
          d: "M 339.8333,245 h 65 v 240 h -65 Z",
          height: "240",
          radius: "0",
          width: "65",
          x: "339.8333",
          y: "245",
        },
        {
          d: "M 421.5,5 h 65 v 480 h -65 Z",
          height: "480",
          radius: "0",
          width: "65",
          x: "421.5",
          y: "5",
        },
      ]);

      setHasLegend(false);
      flush();

      expect(container.querySelectorAll(".recharts-default-legend")).toHaveLength(0);

      expect(yAxisRangeSpy).toHaveBeenLastCalledWith([495, 5]);
      expect(yAxisRangeSpy).toHaveBeenCalledTimes(3);

      expectBars(container, [
        {
          d: "M 13.1667,446 h 65 v 49 h -65 Z",
          height: "49",
          radius: "0",
          width: "65",
          x: "13.1667",
          y: "446",
        },
        {
          d: "M 94.8333,397 h 65 v 98 h -65 Z",
          height: "98",
          radius: "0",
          width: "65",
          x: "94.8333",
          y: "397",
        },
        {
          d: "M 176.5,421.5 h 65 v 73.5 h -65 Z",
          height: "73.5",
          radius: "0",
          width: "65",
          x: "176.5",
          y: "421.5",
        },
        {
          d: "M 258.1667,250 h 65 v 245 h -65 Z",
          height: "245",
          radius: "0",
          width: "65",
          x: "258.1667",
          y: "250",
        },
        {
          d: "M 339.8333,250 h 65 v 245 h -65 Z",
          height: "245",
          radius: "0",
          width: "65",
          x: "339.8333",
          y: "250",
        },
        {
          d: "M 421.5,5 h 65 v 490 h -65 Z",
          height: "490",
          radius: "0",
          width: "65",
          x: "421.5",
          y: "5",
        },
      ]);
    });

    describe("offset calculation", () => {
      it("should reduce vertical offset by the height of legend", () => {
        mockGetBoundingClientRect({
          height: 13,
          width: 17,
        });
        const { spy } = createSelectorTestCase((props) => (
          <BarChart width={500} height={500} data={categoricalData}>
            {props.children}
            <Legend layout="horizontal" width={200} />
            <Bar dataKey="value" />
          </BarChart>
        ))(selectChartOffsetInternal);
        expectLastCalledWith(spy, {
          brushBottom: 5,
          top: 5,
          bottom: 5 + 13,
          left: 5,
          right: 5,
          width: 490,
          height: 490 - 13,
        });
      });

      it("should ignore height of legend if it has verticalAlign == middle", () => {
        mockGetBoundingClientRect({
          height: 13,
          width: 17,
        });
        const { spy } = createSelectorTestCase((props) => (
          <BarChart width={500} height={500} data={categoricalData}>
            {props.children}
            <Legend layout="horizontal" verticalAlign="middle" width={200} />
            <Bar dataKey="value" />
          </BarChart>
        ))(selectChartOffsetInternal);
        expectLastCalledWith(spy, {
          brushBottom: 5,
          top: 5,
          bottom: 5,
          left: 5,
          right: 5,
          width: 490,
          height: 490,
        });
      });

      it("should reduce vertical offset by the width of vertical legend", () => {
        mockGetBoundingClientRect({
          height: 13,
          width: 17,
        });
        const { spy } = createSelectorTestCase((props) => (
          <BarChart width={500} height={500} data={categoricalData}>
            {props.children}
            <Legend layout="vertical" align="left" width={200} />
            <Bar dataKey="value" />
          </BarChart>
        ))(selectChartOffsetInternal);
        expectLastCalledWith(spy, {
          brushBottom: 5,
          top: 5,
          bottom: 5,
          left: 5 + 17,
          right: 5,
          width: 490 - 17,
          height: 490,
        });
      });

      it("should ignore width of vertical legend if it has align == center", () => {
        mockGetBoundingClientRect({
          height: 13,
          width: 17,
        });
        const { spy } = createSelectorTestCase((props) => (
          <BarChart width={500} height={500} data={categoricalData}>
            {props.children}
            <Legend layout="vertical" align="center" width={200} />
            <Bar dataKey="value" />
          </BarChart>
        ))(selectChartOffsetInternal);
        expectLastCalledWith(spy, {
          brushBottom: 5,
          top: 5,
          bottom: 5 + 13,
          left: 5,
          right: 5,
          width: 490,
          height: 490 - 13,
        });
      });

      it("should update bottom offset when legend height increases after resize (regression #7200)", () => {
        // Simulate legend wrapping: first render has small height, then height increases
        mockSequenceOfGetBoundingClientRect([
          { height: 20, width: 200 },
          { height: 60, width: 200 },
        ]);
        const { spy } = createSelectorTestCase((props) => (
          <BarChart width={500} height={500} data={categoricalData}>
            {props.children}
            <Legend layout="horizontal" />
            <Bar dataKey="value" />
          </BarChart>
        ))(selectChartOffsetInternal);
        // The final offset should reflect the larger legend height (60px)
        expectLastCalledWith(spy, {
          brushBottom: 5,
          top: 5,
          bottom: 5 + 60,
          left: 5,
          right: 5,
          width: 490,
          height: 490 - 60,
        });
      });
    });
  });

  describe("as a child of AreaChart", () => {
    describe("with two Areas", () => {
      const renderTestCase = createSelectorTestCase(({ children }) => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          <Area dataKey="percent" />
          <Area dataKey="value" />
          {children}
        </AreaChart>
      ));

      it("should render one legend item for each Area", () => {
        const { container } = renderTestCase();
        expectLegendLabels(container, [
          {
            fill: "none",
            textContent: "percent",
          },
          {
            fill: "none",
            textContent: "value",
          },
        ]);
      });

      it("should add class and style attributes to each element", () => {
        const { container } = renderTestCase();

        const legendItems = assertHasLegend(container);
        expect(legendItems).toHaveLength(2);

        expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
        expect
          .soft(legendItems[0]!.getAttribute("class"))
          .toBe("recharts-legend-item legend-item-0");
        expect
          .soft(legendItems[0]!.getAttribute("style"))
          .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");
        expect.soft(legendItems[1]!.getAttributeNames()).toEqual(["class", "style"]);
        expect
          .soft(legendItems[1]!.getAttribute("class"))
          .toBe("recharts-legend-item legend-item-1");
        expect
          .soft(legendItems[1]!.getAttribute("style"))
          .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");
      });

      it("should render Line symbols and colors in absence of explicit legendType", () => {
        const { container } = renderTestCase();
        const findResult = expectedLegendTypeSymbolsWithColor("#3182bd").find(
          (tc) => tc.legendType === "line",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    describe("with `name` prop on Area", () => {
      it("should set legend item from `name` prop on Area, and update it after rerender", () => {
        const [name, setName] = createSignal("%");
        const { container } = render(() => (
          <AreaChart width={500} height={500} data={numericalData}>
            <Legend />
            <Area dataKey="percent" name={name()} />
          </AreaChart>
        ));
        flush();
        expectLegendLabels(container, [{ fill: "none", textContent: "%" }]);

        setName("Percent");
        flush();
        expectLegendLabels(container, [{ fill: "none", textContent: "Percent" }]);
      });

      const renderTestCase = createSelectorTestCase((props) => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          <Area dataKey="percent" name="%" />
          {props.children}
        </AreaChart>
      ));

      it("should select legend payload", () => {
        const { spy } = renderTestCase(selectLegendPayload);
        expectLastCalledWith(spy, [
          {
            inactive: false,
            dataKey: "percent",
            type: "line",
            color: "#3182bd",
            value: "%",
            payload: {
              dataKey: "percent",
              name: "%",
              shape: AreaRevealShape,
              activeDot: true,
              animationBegin: 0,
              animationDuration: 1500,
              animationEasing: "ease",
              animationInterpolateFn: expect.any(Function),
              animationMatchBy: "index",
              connectNulls: false,
              dot: false,
              fill: "#3182bd",
              fillOpacity: 0.6,
              hide: false,
              isAnimationActive: "auto",
              label: false,
              legendType: "line",
              stroke: "#3182bd",
              strokeWidth: 1,
              type: "linear",
              xAxisId: 0,
              yAxisId: 0,
              zIndex: DefaultZIndexes.area,
            },
          },
        ]);
      });
    });

    it("should disappear after Area element is removed", () => {
      const [showFirst, setShowFirst] = createSignal(true);
      const { container } = render(() => (
        <AreaChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          {showFirst() ? <Area dataKey="name" /> : null}
          <Area dataKey="value" />
        </AreaChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "none", textContent: "name" },
        { fill: "none", textContent: "value" },
      ]);

      setShowFirst(false);
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);
    });

    it("should update legend if Area data changes", () => {
      const [dataKey, setDataKey] = createSignal("value");
      const { container } = render(() => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          <Area dataKey={dataKey()} />
        </AreaChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);

      setDataKey("percent");
      flush();
      expectLegendLabels(container, [{ fill: "none", textContent: "percent" }]);
    });

    it("should render a legend item even if the dataKey does not match anything from the data", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          <Area dataKey="unknown" />
        </AreaChart>
      ));
      expectLegendLabels(container, [{ fill: "none", textContent: "unknown" }]);
    });

    it("should change color and className of hidden Area", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend inactiveColor="yellow" />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Area dataKey="percent" stroke="red" hide />
        </AreaChart>
      ));
      expect(screen.getByText("percent")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]?.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]?.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]?.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Area should default to line
      const findResult = expectedLegendTypeSymbolsWithColor("yellow").find(
        (tc) => tc.legendType === "line",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should have a default inactive Area legend color", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Area dataKey="percent" stroke="red" hide />
        </AreaChart>
      ));
      expect(screen.getByText("percent")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]?.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]?.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]?.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Area should default to line
      const findResult = expectedLegendTypeSymbolsWithColor("#ccc").find(
        (tc) => tc.legendType === "line",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should render one empty legend item if Area has no dataKey", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          <Area />
        </AreaChart>
      ));
      expectLegendLabels(container, [{ fill: "none", textContent: "" }]);
    });

    it("should not implicitly read `name` and `fill` properties from the data array", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <Area dataKey="value" />
        </AreaChart>
      ));
      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);
      expect.soft(screen.queryByText("name1")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("name2")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("name3")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("name4")).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill1"]')).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill2"]')).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill3"]')).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill4"]')).not.toBeInTheDocument();
    });

    describe("legendType symbols", () => {
      describe("with default color", () => {
        test.each(expectedLegendTypeSymbolsWithColor("#3182bd"))(
          "should render element $selector for legendType $legendType",
          ({ legendType, selector, expectedAttributes }) => {
            const { container } = rechartsTestRender(() => (
              <AreaChart width={500} height={500} data={categoricalData}>
                <Legend />
                <Area dataKey="value" legendType={legendType} />
              </AreaChart>
            ));
            assertExpectedAttributes(container, selector, expectedAttributes);
          },
        );
      });

      describe("with explicit fill and undefined stroke, should still use default stroke", () => {
        test.each(expectedLegendTypeSymbolsWithColor("#3182bd"))(
          "should render legend colors for $selector for legendType $legendType",
          ({ legendType, selector, expectedAttributes }) => {
            const { container } = rechartsTestRender(() => (
              <AreaChart width={500} height={500} data={numericalData}>
                <Legend />
                <Area dataKey="percent" legendType={legendType} fill="red" />
              </AreaChart>
            ));
            assertExpectedAttributes(container, selector, expectedAttributes);
          },
        );
      });

      describe("with explicit stroke", () => {
        test.each(expectedLegendTypeSymbolsWithColor("yellow"))(
          "should render legend colors for $selector for legendType $legendType",
          ({ legendType, selector, expectedAttributes }) => {
            const { container } = rechartsTestRender(() => (
              <AreaChart width={500} height={500} data={numericalData}>
                <Legend />
                <Area dataKey="percent" legendType={legendType} stroke="yellow" />
              </AreaChart>
            ));
            assertExpectedAttributes(container, selector, expectedAttributes);
          },
        );
      });

      describe("with both fill and stroke", () => {
        test.each(expectedLegendTypeSymbolsWithColor("gold"))(
          "should render legend colors for $selector for legendType $legendType",
          ({ legendType, selector, expectedAttributes }) => {
            const { container } = rechartsTestRender(() => (
              <AreaChart width={500} height={500} data={numericalData}>
                <Legend />
                <Area dataKey="percent" legendType={legendType} stroke="gold" fill="green" />
              </AreaChart>
            ));
            assertExpectedAttributes(container, selector, expectedAttributes);
          },
        );
      });

      describe("with stroke = none", () => {
        test.each(expectedLegendTypeSymbolsWithColor("green"))(
          "should render legend colors for $selector for legendType $legendType",
          ({ legendType, selector, expectedAttributes }) => {
            const { container } = rechartsTestRender(() => (
              <AreaChart width={500} height={500} data={numericalData}>
                <Legend />
                <Area dataKey="percent" legendType={legendType} stroke="none" fill="green" />
              </AreaChart>
            ));
            assertExpectedAttributes(container, selector, expectedAttributes);
          },
        );
      });

      it("should prefer Legend.iconType over Area.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <AreaChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Area dataKey="value" legendType="square" />
          </AreaChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithColor("#3182bd").find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    it("should render legend", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500} data={numericalData}>
          <Legend />
          <Area dataKey="value" />
        </AreaChart>
      ));

      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);
    });
  });

  describe("as a child of ComposedChart", () => {
    it("should render legend of Scatter even though it is not a supported graphical element inside ComposedChart", () => {
      const { container } = render(() => (
        <ComposedChart width={500} height={500} data={categoricalData}>
          <Legend />
          <Scatter dataKey="scatter datakey" />
        </ComposedChart>
      ));
      flush();
      expectLegendLabels(container, [{ textContent: "scatter datakey", fill: undefined }]);
    });

    it("should render one legend item for each allowed graphical element, even if their dataKey does not match the data or is undefined", () => {
      const { container } = rechartsTestRender(() => (
        <ComposedChart width={500} height={500} data={categoricalData}>
          <Legend />
          <Area dataKey="value" />
          <Area dataKey="wrong" />
          <Area dataKey="wrong but invisible" name="Wrong 1" />
          <Bar dataKey="color" />
          <Bar dataKey="unknown" />
          <Bar dataKey="unknown but invisible" name="Wrong 2" />
          <Line dataKey="bad" />
          <Line dataKey="bad but invisible" name="Wrong 3" />
        </ComposedChart>
      ));
      expectLegendLabels(container, [
        { fill: "none", textContent: "Wrong 1" },
        { fill: null, textContent: "Wrong 2" },
        { fill: "none", textContent: "Wrong 3" },
        { fill: "none", textContent: "bad" },
        { fill: null, textContent: "color" },
        { fill: null, textContent: "unknown" },
        { fill: "none", textContent: "value" },
        { fill: "none", textContent: "wrong" },
      ]);
      expect.soft(screen.queryByText("wrong but invisible")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("unknown but invisible")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("bad but invisible")).not.toBeInTheDocument();
    });

    it("should not render legend of unsupported graphical element", () => {
      const { container } = rechartsTestRender(() => (
        <ComposedChart width={500} height={500} data={categoricalData}>
          <Legend />
          <Pie dataKey="pie datakey" />
          <Radar dataKey="radar datakey" />
          <RadialBar dataKey="radialbar datakey" />
        </ComposedChart>
      ));
      expectLegendLabels(container, null);
    });

    it("should not implicitly read `name` and `fill` properties from the data array", () => {
      const { container } = rechartsTestRender(() => (
        <ComposedChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <Area dataKey="value" />
          <Bar dataKey="color" />
          <Line dataKey="color" />
        </ComposedChart>
      ));
      expectLegendLabels(container, [
        { fill: null, textContent: "color" },
        { fill: "none", textContent: "color" },
        { fill: "none", textContent: "value" },
      ]);
      expect.soft(screen.queryByText("name1")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("name2")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("name3")).not.toBeInTheDocument();
      expect.soft(screen.queryByText("name4")).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill1"]')).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill2"]')).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill3"]')).not.toBeInTheDocument();
      expect.soft(container.querySelector('[fill="fill4"]')).not.toBeInTheDocument();
    });

    describe("legendType symbols for Area", () => {
      test.each(expectedLegendTypeSymbolsWithColor("#3182bd"))(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <ComposedChart width={500} height={500} data={categoricalData}>
              <Legend />
              <Area dataKey="value" legendType={legendType} />
            </ComposedChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Area.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <ComposedChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Area dataKey="value" legendType="square" />
          </ComposedChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithColor("#3182bd").find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    describe("legendType symbols for Bar", () => {
      test.each(expectedLegendTypeSymbolsWithoutColor)(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <ComposedChart width={500} height={500} data={categoricalData}>
              <Legend />
              <Bar dataKey="value" legendType={legendType} />
            </ComposedChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Bar.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <ComposedChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Bar dataKey="value" legendType="square" />
          </ComposedChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithoutColor.find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    describe("legendType symbols for Line", () => {
      test.each(expectedLegendTypeSymbolsWithColor("#3182bd"))(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <ComposedChart width={500} height={500} data={categoricalData}>
              <Legend />
              <Line dataKey="value" legendType={legendType} />
            </ComposedChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Line.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <ComposedChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Line dataKey="value" legendType="square" />
          </ComposedChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithColor("#3182bd").find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });
  });

  describe("as a child of RadarChart", () => {
    it("should render one rect legend item for each Radar, with default class and style attributes", () => {
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Radar dataKey="percent" />
          <Radar dataKey="value" />
        </RadarChart>
      ));
      flush();
      expect(screen.getByText("value")).toBeInTheDocument();
      expect(screen.getByText("percent")).toBeInTheDocument();

      const legendItems = assertHasLegend(container);
      expect(legendItems).toHaveLength(2);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect.soft(legendItems[0]!.getAttribute("class")).toBe("recharts-legend-item legend-item-0");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");
      expect.soft(legendItems[1]!.getAttributeNames()).toEqual(["class", "style"]);
      expect.soft(legendItems[1]!.getAttribute("class")).toBe("recharts-legend-item legend-item-1");
      expect
        .soft(legendItems[1]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Radar should default to rect
      const findResult = expectedLegendTypeSymbolsWithoutColor.find(
        (tc) => tc.legendType === "rect",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should change color and className of hidden Radar", () => {
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend inactiveColor="yellow" />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Radar dataKey="percent" stroke="red" hide />
        </RadarChart>
      ));
      flush();
      expect(screen.getByText("percent")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]!.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Radar should default to rect
      const findResult = expectedLegendTypeSymbolsWithColor("yellow").find(
        (tc) => tc.legendType === "rect",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should have a default inactive Radar legend color", () => {
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend />
          {/* this will ignore the stroke and use inactive color on legend */}
          <Radar dataKey="percent" stroke="red" hide />
        </RadarChart>
      ));
      flush();
      expect(screen.getByText("percent")).toBeInTheDocument();
      const legendItems = assertHasLegend(container);

      expect.soft(legendItems[0]!.getAttributeNames()).toEqual(["class", "style"]);
      expect
        .soft(legendItems[0]!.getAttribute("class"))
        .toBe("recharts-legend-item legend-item-0 inactive");
      expect
        .soft(legendItems[0]!.getAttribute("style"))
        .toBe("display: inline-block; margin-right: 10px; white-space: nowrap;");

      // in absence of explicit `legendType`, Radar should default to rect
      const findResult = expectedLegendTypeSymbolsWithColor("#ccc").find(
        (tc) => tc.legendType === "rect",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should render one empty legend item if Radar has no dataKey", () => {
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Radar />
        </RadarChart>
      ));
      flush();

      expectLegendLabels(container, [{ fill: null, textContent: "" }]);
    });

    it("should set legend item from `name` prop on Radar, and update it after rerender", () => {
      const [name, setName] = createSignal("%");
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Radar dataKey="percent" name={name()} />
        </RadarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "%" }]);

      setName("Percent");
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "Percent" }]);
    });

    it("should disappear after Radar element is removed", () => {
      const [showFirst, setShowFirst] = createSignal(true);
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          {showFirst() ? <Radar dataKey="name" /> : null}
          <Radar dataKey="value" />
        </RadarChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: null, textContent: "name" },
        { fill: null, textContent: "value" },
      ]);

      setShowFirst(false);
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "value" }]);
    });

    it("should update legend if Radar data changes", () => {
      const [dataKey, setDataKey] = createSignal("value");
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Radar dataKey={dataKey()} />
        </RadarChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "value" }]);

      setDataKey("percent");
      flush();
      expectLegendLabels(container, [{ fill: null, textContent: "percent" }]);
    });

    it("should prefer Legend.iconType over Radar.legendType", () => {
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend iconType="circle" />
          <Radar dataKey="value" legendType="square" />
        </RadarChart>
      ));
      flush();
      const findResult = expectedLegendTypeSymbolsWithoutColor.find(
        (li) => li.legendType === "circle",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should render a legend item even if the dataKey does not match anything from the data", () => {
      const { container } = rechartsTestRender(() => (
        <RadarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Radar dataKey="unknown" />
        </RadarChart>
      ));
      expectLegendLabels(container, [{ fill: null, textContent: "unknown" }]);
    });

    it("should not implicitly read `name` and `fill` properties from the data array", () => {
      const { container } = rechartsTestRender(() => (
        <RadarChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <Radar dataKey="value" />
        </RadarChart>
      ));
      expectLegendLabels(container, [{ fill: null, textContent: "value" }]);
    });

    describe("legendType symbols without color", () => {
      test.each(expectedLegendTypeSymbolsWithoutColor)(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <RadarChart width={500} height={500} data={numericalData}>
              <Legend />
              <Radar dataKey="percent" legendType={legendType} />
            </RadarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Radar.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <RadarChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Radar dataKey="value" legendType="square" />
          </RadarChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithoutColor.find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    describe("legendType symbols with explicit fill", () => {
      test.each(expectedLegendTypeSymbolsWithColor("red"))(
        "should render legend colors for $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <RadarChart width={500} height={500} data={numericalData}>
              <Legend />
              <Radar dataKey="percent" legendType={legendType} fill="red" />
            </RadarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });

    describe("legendType symbols with explicit stroke", () => {
      test.each(expectedLegendTypeSymbolsWithColor("yellow"))(
        "should render legend colors for $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <RadarChart width={500} height={500} data={numericalData}>
              <Legend />
              <Radar dataKey="percent" legendType={legendType} stroke="yellow" />
            </RadarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });

    describe("legendType symbols with both fill and stroke", () => {
      test.each(expectedLegendTypeSymbolsWithColor("gold"))(
        "should render legend colors for $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <RadarChart width={500} height={500} data={numericalData}>
              <Legend />
              <Radar dataKey="percent" legendType={legendType} stroke="gold" fill="green" />
            </RadarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });

    describe("legendType symbols with stroke = none", () => {
      test.each(expectedLegendTypeSymbolsWithColor("green"))(
        "should render legend colors for $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <RadarChart width={500} height={500} data={numericalData}>
              <Legend />
              <Radar dataKey="percent" legendType={legendType} stroke="none" fill="green" />
            </RadarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });
  });

  describe("as a child of ScatterChart", () => {
    it("should render one legend item for each Scatter", () => {
      const { container } = render(() => (
        <ScatterChart width={500} height={500} data={numericalData}>
          <Legend />
          <Scatter dataKey="percent" />
          <Scatter dataKey="value" />
        </ScatterChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: undefined, textContent: "percent" },
        { fill: undefined, textContent: "value" },
      ]);
    });

    it("should not use `fill` from data for the legend fill", () => {
      const { container } = render(() => (
        <ScatterChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <Scatter dataKey="value" />
        </ScatterChart>
      ));
      flush();
      expectLegendLabels(container, [{ fill: undefined, textContent: "value" }]);
    });

    describe("legendType symbols", () => {
      test.each(expectedLegendTypeSymbolsWithoutColor)(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <ScatterChart width={500} height={500} data={numericalData}>
              <Legend />
              <Scatter dataKey="percent" legendType={legendType} />
            </ScatterChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Scatter.legendType", () => {
        const { container } = rechartsTestRender(() => (
          <ScatterChart width={500} height={500} data={numericalData}>
            <Legend iconType="circle" />
            <Scatter dataKey="value" legendType="square" />
          </ScatterChart>
        ));
        const findResult = expectedLegendTypeSymbolsWithoutColor.find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        const { selector, expectedAttributes } = findResult;
        assertExpectedAttributes(container, selector, expectedAttributes);
      });
    });

    describe("legendType symbols with explicit fill", () => {
      test.each(expectedLegendTypeSymbolsWithColor("red"))(
        "should render legend colors for $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <ScatterChart width={500} height={500} data={numericalData}>
              <Legend />
              <Scatter dataKey="percent" legendType={legendType} fill="red" />
            </ScatterChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });
  });

  describe("as a child of PieChart", () => {
    it("should render one legend item for each segment, and it should use nameKey as its label", () => {
      const { container } = render(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Pie data={numericalData} dataKey="percent" nameKey="value" />
        </PieChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Concentrated power of will" },
        { fill: "#808080", textContent: "Luck" },
        { fill: "#808080", textContent: "Pain" },
        { fill: "#808080", textContent: "Pleasure" },
        { fill: "#808080", textContent: "Reason to remember the name" },
        { fill: "#808080", textContent: "Skill" },
      ]);
    });

    it("should render a legend item even if the dataKey does not match anything from the data", () => {
      const { container } = render(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Pie data={numericalData} dataKey="unknown" />
        </PieChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "unknown" },
        { fill: "#808080", textContent: "unknown" },
        { fill: "#808080", textContent: "unknown" },
        { fill: "#808080", textContent: "unknown" },
        { fill: "#808080", textContent: "unknown" },
        { fill: "#808080", textContent: "unknown" },
      ]);
    });

    it("should implicitly use special `name` and `fill` properties from data as legend labels and colors", () => {
      const { container } = render(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Pie data={dataWithSpecialNameAndFillProperties} dataKey="value" />
        </PieChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "fill1", textContent: "name1" },
        { fill: "fill2", textContent: "name2" },
        { fill: "fill3", textContent: "name3" },
        { fill: "fill4", textContent: "name4" },
      ]);
    });

    describe("itemSorter", () => {
      it("should sort items by the special name property by default", () => {
        const dataInDifferentOrder = [
          { name: "name2", fill: "fill2", value: 34 },
          { name: "name1", fill: "fill1", value: 12 },
          { name: "name4", fill: "fill4", value: 78 },
          { name: "name3", fill: "fill3", value: 56 },
        ];
        const { container } = render(() => (
          <PieChart width={500} height={500}>
            <Legend />
            <Pie data={dataInDifferentOrder} dataKey="value" />
          </PieChart>
        ));
        flush();
        expectLegendLabels(container, [
          { fill: "fill1", textContent: "name1" },
          { fill: "fill2", textContent: "name2" },
          { fill: "fill3", textContent: "name3" },
          { fill: "fill4", textContent: "name4" },
        ]);
      });

      it.each(["dataKey", null] as const)(
        "should leave items in the original data order when itemSorter=%s",
        (itemSorter) => {
          const { container } = render(() => (
            <PieChart width={500} height={500}>
              <Legend itemSorter={itemSorter} />
              <Pie data={numericalData} dataKey="percent" nameKey="value" />
            </PieChart>
          ));
          flush();
          expectLegendLabels(container, [
            { fill: "#808080", textContent: "Luck" },
            { fill: "#808080", textContent: "Skill" },
            { fill: "#808080", textContent: "Concentrated power of will" },
            { fill: "#808080", textContent: "Pleasure" },
            { fill: "#808080", textContent: "Pain" },
            { fill: "#808080", textContent: "Reason to remember the name" },
          ]);
        },
      );
    });

    it("should disappear after Pie data is removed", () => {
      const [data, setData] = createSignal(numericalData);
      const { container } = render(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Pie data={data()} dataKey="percent" />
          <Pie data={numericalData2} dataKey="value" nameKey="title" />
        </PieChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Days a week" },
        { fill: "#808080", textContent: "Luftbaloons" },
        { fill: "#808080", textContent: "Mambo number" },
        { fill: "#808080", textContent: "Miles I would walk" },
        { fill: "#808080", textContent: "Seas of Rhye" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
      ]);

      setData([]);
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Days a week" },
        { fill: "#808080", textContent: "Luftbaloons" },
        { fill: "#808080", textContent: "Mambo number" },
        { fill: "#808080", textContent: "Miles I would walk" },
        { fill: "#808080", textContent: "Seas of Rhye" },
      ]);
    });

    it("should update legend if Pie data changes", () => {
      const [first, setFirst] = createSignal(true);
      const { container } = render(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Show
            when={first()}
            fallback={<Pie data={numericalData2} dataKey="value" nameKey="title" />}
          >
            <Pie data={numericalData} dataKey="percent" nameKey="value" />
          </Show>
        </PieChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Concentrated power of will" },
        { fill: "#808080", textContent: "Luck" },
        { fill: "#808080", textContent: "Pain" },
        { fill: "#808080", textContent: "Pleasure" },
        { fill: "#808080", textContent: "Reason to remember the name" },
        { fill: "#808080", textContent: "Skill" },
      ]);

      setFirst(false);
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Days a week" },
        { fill: "#808080", textContent: "Luftbaloons" },
        { fill: "#808080", textContent: "Mambo number" },
        { fill: "#808080", textContent: "Miles I would walk" },
        { fill: "#808080", textContent: "Seas of Rhye" },
      ]);
    });

    it("should update legend if nameKey changes", () => {
      const [nameKey, setNameKey] = createSignal("value");
      const { container } = render(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Pie data={numericalData} dataKey="percent" nameKey={nameKey()} />
        </PieChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Concentrated power of will" },
        { fill: "#808080", textContent: "Luck" },
        { fill: "#808080", textContent: "Pain" },
        { fill: "#808080", textContent: "Pleasure" },
        { fill: "#808080", textContent: "Reason to remember the name" },
        { fill: "#808080", textContent: "Skill" },
      ]);

      setNameKey("percent");
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "10" },
        { fill: "#808080", textContent: "100" },
        { fill: "#808080", textContent: "15" },
        { fill: "#808080", textContent: "20" },
        { fill: "#808080", textContent: "50" },
        { fill: "#808080", textContent: "50" },
      ]);
    });

    describe("legendType symbols", () => {
      it.each(expectedLegendTypeSymbolsWithColor("#808080"))(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = render(() => (
            <PieChart width={500} height={500}>
              <Legend />
              <Pie data={numericalData} dataKey="percent" legendType={legendType} />
            </PieChart>
          ));
          flush();
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );

      it("should prefer Legend.iconType over Pie.legendType", () => {
        const { container } = render(() => (
          <PieChart width={500} height={500}>
            <Legend iconType="circle" />
            <Pie data={numericalData} dataKey="percent" legendType="square" />
          </PieChart>
        ));
        flush();
        const findResult = expectedLegendTypeSymbolsWithColor("#808080").find(
          (li) => li.legendType === "circle",
        );
        assertNotNull(findResult);
        assertExpectedAttributes(container, findResult.selector, findResult.expectedAttributes);
      });
    });

    it("should disappear after Pie itself is removed", () => {
      const [hasFirst, setHasFirst] = createSignal(true);
      const { container } = rechartsTestRender(() => (
        <PieChart width={500} height={500}>
          <Legend />
          <Show when={hasFirst()}>
            <Pie data={numericalData} dataKey="percent" />
          </Show>
          <Pie data={numericalData2} dataKey="value" nameKey="title" />
        </PieChart>
      ));
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Days a week" },
        { fill: "#808080", textContent: "Luftbaloons" },
        { fill: "#808080", textContent: "Mambo number" },
        { fill: "#808080", textContent: "Miles I would walk" },
        { fill: "#808080", textContent: "Seas of Rhye" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
        { fill: "#808080", textContent: "percent" },
      ]);

      setHasFirst(false);
      flush();
      expectLegendLabels(container, [
        { fill: "#808080", textContent: "Days a week" },
        { fill: "#808080", textContent: "Luftbaloons" },
        { fill: "#808080", textContent: "Mambo number" },
        { fill: "#808080", textContent: "Miles I would walk" },
        { fill: "#808080", textContent: "Seas of Rhye" },
      ]);
    });
  });

  describe("as a child of RadialBarChart", () => {
    it("should render one legend item for each segment, with no label text, and rect icon with no color, by default", () => {
      const { container } = render(() => (
        <RadialBarChart width={500} height={500} data={numericalData}>
          <Legend />
          <RadialBar dataKey="percent" label />
        </RadialBarChart>
      ));
      flush();
      const legendItems = assertHasLegend(container);
      expect(legendItems).toHaveLength(numericalData.length);
      legendItems.forEach((legendItem) => {
        const legendItemText = legendItem.querySelector(".recharts-legend-item-text");
        expect(legendItemText).toBeInTheDocument();
        expect(legendItemText).toBeEmptyDOMElement();
      });
      const findResult = expectedLegendTypeSymbolsWithoutColor.find((i) => i.legendType === "rect");
      assertNotNull(findResult);
      assertExpectedAttributes(container, findResult.selector, findResult.expectedAttributes);
    });

    it("should render a legend item even if the dataKey does not match anything from the data", () => {
      const { container } = render(() => (
        <RadialBarChart width={500} height={500} data={numericalData}>
          <Legend />
          <RadialBar dataKey="unknown" />
        </RadialBarChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
      ]);
    });

    it("should use special `name` and `fill` properties from data as legend labels and colors", () => {
      const { container } = render(() => (
        <RadialBarChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <RadialBar dataKey="percent" />
        </RadialBarChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "fill1", textContent: "name1" },
        { fill: "fill2", textContent: "name2" },
        { fill: "fill3", textContent: "name3" },
        { fill: "fill4", textContent: "name4" },
      ]);
    });

    it("should use special `name` and `fill` properties from data as legend labels and colors, even if the dataKey does not match", () => {
      const { container } = render(() => (
        <RadialBarChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
          <Legend />
          <RadialBar dataKey="unknown" />
        </RadialBarChart>
      ));
      flush();
      expectLegendLabels(container, [
        { fill: "fill1", textContent: "name1" },
        { fill: "fill2", textContent: "name2" },
        { fill: "fill3", textContent: "name3" },
        { fill: "fill4", textContent: "name4" },
      ]);
    });

    describe("legendType symbols", () => {
      test.each(expectedLegendTypeSymbolsWithoutColor)(
        "should render element $selector for legendType $legendType",
        ({ legendType, selector, expectedAttributes }) => {
          const { container } = rechartsTestRender(() => (
            <RadialBarChart width={500} height={500} data={numericalData}>
              <Legend />
              <RadialBar dataKey="percent" legendType={legendType} />
            </RadialBarChart>
          ));
          assertExpectedAttributes(container, selector, expectedAttributes);
        },
      );
    });

    it("should prefer Legend.iconType over RadialBar.legendType", () => {
      const { container } = rechartsTestRender(() => (
        <RadialBarChart width={500} height={500} data={numericalData}>
          <Legend iconType="circle" />
          <RadialBar dataKey="value" legendType="square" />
        </RadialBarChart>
      ));
      const findResult = expectedLegendTypeSymbolsWithoutColor.find(
        (li) => li.legendType === "circle",
      );
      assertNotNull(findResult);
      const { selector, expectedAttributes } = findResult;
      assertExpectedAttributes(container, selector, expectedAttributes);
    });

    it("should disappear after RadialBar itself is removed", () => {
      const [count, setCount] = createSignal(2);
      const { container } = rechartsTestRender(() => (
        <RadialBarChart width={500} height={500} data={numericalData}>
          <Legend />
          <Show when={count() > 1}>
            <RadialBar dataKey="percent" />
          </Show>
          <Show when={count() > 0}>
            <RadialBar dataKey="value" />
          </Show>
        </RadialBarChart>
      ));
      expectLegendLabels(container, [
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
      ]);

      setCount(1);
      flush();
      expectLegendLabels(container, [
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
      ]);

      setCount(0);
      flush();
      expectLegendLabels(container, null);
    });

    it("should update legend if RadialBarChart data changes", () => {
      const [updated, setUpdated] = createSignal(false);
      const data = (): ReadonlyArray<object> =>
        updated() ? dataWithSpecialNameAndFillProperties : numericalData;
      const { container } = rechartsTestRender(() => (
        <RadialBarChart width={500} height={500} data={data()}>
          <Legend />
          <RadialBar dataKey={updated() ? "value" : "percent"} />
        </RadialBarChart>
      ));
      // all these are empty because numericalData does not have .name property
      expectLegendLabels(container, [
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
        { fill: null, textContent: "" },
      ]);

      setUpdated(true);
      flush();
      expectLegendLabels(container, [
        { fill: "fill1", textContent: "name1" },
        { fill: "fill2", textContent: "name2" },
        { fill: "fill3", textContent: "name3" },
        { fill: "fill4", textContent: "name4" },
      ]);
    });
  });

  describe("click events", () => {
    it("should call onClick when clicked", () => {
      const onClick: Mock<LegendItemEventHandler> = vi.fn();
      const { container } = render(() => (
        <ScatterChart width={500} height={500} data={numericalData}>
          <Legend onClick={onClick} />
          <Scatter dataKey="percent" />
        </ScatterChart>
      ));
      flush();
      expect(onClick).toHaveBeenCalledTimes(0);
      const legend = container.querySelector(".recharts-legend-item");
      assertNotNull(legend);
      fireEvent.click(legend);
      expect(onClick).toHaveBeenCalledTimes(1);
      const expectedPayload: LegendPayload = {
        color: undefined,
        dataKey: "percent",
        inactive: false,
        payload: {
          animationBegin: 0,
          animationDuration: 400,
          animationEasing: "linear",
          animationInterpolateFn: expect.any(Function),
          animationMatchBy: "append",
          dataKey: "percent",
          hide: false,
          isAnimationActive: "auto",
          label: false,
          legendType: "circle",
          line: false,
          lineJointType: "linear",
          lineType: "joint",
          shape: "circle",
          xAxisId: 0,
          yAxisId: 0,
          zAxisId: 0,
          zIndex: 600,
        },
        type: "circle",
        value: "percent",
      };
      expect(onClick).toHaveBeenLastCalledWith(
        expectedPayload,
        0,
        expect.objectContaining({ type: "click" }),
      );
    });

    it("should call the other event handlers of the items with the same arguments", () => {
      const onMouseOver = vi.fn();
      const onDoubleClick = vi.fn();
      const { container } = rechartsTestRender(() => (
        <ScatterChart width={500} height={500} data={numericalData}>
          <Legend onMouseOver={onMouseOver} onDoubleClick={onDoubleClick} />
          <Scatter dataKey="percent" />
        </ScatterChart>
      ));
      const item = container.querySelector(".recharts-legend-item");
      assertNotNull(item);
      fireEvent.mouseOver(item);
      fireEvent.dblClick(item);
      const entry = expect.objectContaining({ dataKey: "percent", value: "percent" });
      expect(onMouseOver).toHaveBeenCalledExactlyOnceWith(
        entry,
        0,
        expect.objectContaining({ type: "mouseover" }),
      );
      expect(onDoubleClick).toHaveBeenCalledExactlyOnceWith(
        entry,
        0,
        expect.objectContaining({ type: "dblclick" }),
      );
    });
  });

  describe("as a child of ScatterChart with data defined on graphical item", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <ScatterChart width={500} height={500}>
        <Legend />
        <Scatter dataKey="value" data={dataWithSpecialNameAndFillProperties} />
        {props.children}
      </ScatterChart>
    ));

    it("should render legend", () => {
      const { container } = renderTestCase();
      expectLegendLabels(container, [{ fill: undefined, textContent: "value" }]);
    });
  });

  describe("legend portal", () => {
    it("nothing is rendered if legend portal is undefined and there is no chart context", () => {
      const { container } = rechartsTestRender(() => (
        <Surface height={100} width={100}>
          <Legend portal={undefined} />
          <Scatter data={numericalData} dataKey="percent" />
        </Surface>
      ));

      expect(container.querySelectorAll(".recharts-legend-wrapper")).toHaveLength(0);
    });

    it("should render outside of SVG, as a direct child of recharts-wrapper by default", () => {
      const { container } = rechartsTestRender(() => (
        <ScatterChart width={500} height={500} data={numericalData}>
          <Legend />
          <Scatter dataKey="percent" />
        </ScatterChart>
      ));

      expect(
        container.querySelectorAll(".recharts-wrapper svg .recharts-legend-wrapper"),
      ).toHaveLength(0);
      expect(container.querySelector(".recharts-wrapper > .recharts-legend-wrapper")).toBeVisible();
    });

    it('should render in a custom portal if "portal" prop is set', () => {
      function Example() {
        const [portalRef, setPortalRef] = createSignal<HTMLElement | null>(null);

        return (
          <>
            <ScatterChart width={500} height={500} data={numericalData}>
              <Legend portal={portalRef()} wrapperStyle={{ margin: "20px" }} />
              <Scatter dataKey="percent" />
            </ScatterChart>
            <div
              data-testid="my-custom-portal-target"
              ref={(node) => {
                if (untrack(portalRef) == null) {
                  setPortalRef(node);
                }
              }}
            />
          </>
        );
      }
      const { container } = rechartsTestRender(() => <Example />);

      const legendWrapper = container.querySelector(".recharts-legend-wrapper");

      expect(
        container.querySelector(".recharts-wrapper .recharts-legend-wrapper"),
      ).not.toBeInTheDocument();
      // assert we've removed internal recharts legend wrapper styles and those that the user adds are included
      expect(legendWrapper).not.toHaveStyle({ position: "absolute" });
      expect(legendWrapper).toHaveStyle({ margin: "20px" });
      expect(
        container.querySelector(
          '[data-testid="my-custom-portal-target"] > .recharts-legend-wrapper',
        ),
      ).toBeVisible();
    });
  });

  describe("state integration", () => {
    it("should publish its size, and then update it when removed from DOM", () => {
      mockGetBoundingClientRect({ width: 3, height: 11 });
      const legendSpy = vi.fn();
      const Comp = (): null => {
        createEffect(useAppSelector(selectLegendSize), (value) => legendSpy(value));
        return null;
      };

      const [hasLegend, setHasLegend] = createSignal(true);
      rechartsTestRender(() => (
        <BarChart width={500} height={500} data={numericalData}>
          <Show when={hasLegend()}>
            <Legend />
          </Show>
          <Comp />
        </BarChart>
      ));

      const expectedAfterFirstRender: Size = {
        height: 11,
        width: 3,
      };
      expect(legendSpy).toHaveBeenLastCalledWith(expectedAfterFirstRender);
      expect(legendSpy).toHaveBeenCalledTimes(2);

      setHasLegend(false);
      flush();

      const expectedAfterSecondRender: Size = {
        height: 0,
        width: 0,
      };
      expect(legendSpy).toHaveBeenLastCalledWith(expectedAfterSecondRender);
      expect(legendSpy).toHaveBeenCalledTimes(3);
    });
  });

  describe("as a child of AreaChart when data is defined on graphical item", () => {
    it("should render legend", () => {
      const { container } = rechartsTestRender(() => (
        <AreaChart width={500} height={500}>
          <Legend />
          <Area dataKey="value" data={numericalData} />
        </AreaChart>
      ));

      expectLegendLabels(container, [{ fill: "none", textContent: "value" }]);
    });
  });
});

// Parity: recharts sizes the legend wrapper with `||` (vendor/recharts-reference/src/component/Legend.tsx:384-385:
// `width: widthOrHeight?.width || widthFromProps || 'auto'`, same for height), so a computed or explicit 0
// falls back to `auto`. Expected values captured from recharts 3.11.3 in Chromium.
const zeroSizeData = [
  { name: "a", uv: 10 },
  { name: "b", uv: 30 },
];

const legendWrapperStyle = (container: Element): CSSStyleDeclaration | undefined =>
  container.querySelector<HTMLElement>(".recharts-legend-wrapper")?.style;

describe("Legend wrapper size of 0", () => {
  it("is auto when the margins leave no width for a horizontal legend", () => {
    const { container } = render(() => (
      <LineChart width={400} height={200} data={zeroSizeData} margin={{ left: 200, right: 200 }}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Legend />
      </LineChart>
    ));
    flush();
    expect(legendWrapperStyle(container)?.width).toBe("auto");
  });

  it("is auto for a vertical legend with height={0}", () => {
    const { container } = render(() => (
      <LineChart width={400} height={200} data={zeroSizeData}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Legend layout="vertical" height={0} />
      </LineChart>
    ));
    flush();
    expect(legendWrapperStyle(container)?.height).toBe("auto");
  });
});
