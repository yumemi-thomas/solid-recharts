// Solid port of recharts 3.8.1 test/helper/parameterizedTestCases.tsx (commit 7a23854).
import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { CartesianLayout, EventThrottlingProps } from "../../src/util/types";
import {
  AreaChart,
  BarChart,
  ComposedChart,
  FunnelChart,
  LineChart,
  Sankey,
  Scatter,
  ScatterChart,
  SunburstChart,
  Treemap,
} from "../../src";
import { exampleSankeyData, exampleSunburstData, exampleTreemapData } from "../_data";
import type { TooltipIndex } from "../../src/state/tooltipSlice";

export type CartesianChartTestCase = {
  ChartElement: (
    props: {
      children?: JSX.Element;
      width?: number;
      height?: number;
      data?: unknown[];
      layout?: CartesianLayout;
      compact?: boolean;
      class?: string;
      onClick?: (param: unknown) => void;
      onMouseEnter?: (param: unknown) => void;
      onMouseMove?: (param: unknown) => void;
      onMouseLeave?: (param: unknown) => void;
      onTouchStart?: (param: unknown) => void;
      onTouchMove?: (param: unknown) => void;
      onTouchEnd?: (param: unknown) => void;
    } & EventThrottlingProps,
  ) => JSX.Element;
  testName: string;
  tooltipIndex: NonNullable<TooltipIndex>;
};

function makeCompact({
  ChartElement,
  testName,
  tooltipIndex,
}: CartesianChartTestCase): CartesianChartTestCase {
  return {
    ChartElement: (props) => <ChartElement {...props} compact />,
    testName: `compact ${testName}`,
    tooltipIndex,
  };
}

export function includingCompact(
  testCases: ReadonlyArray<CartesianChartTestCase>,
): ReadonlyArray<CartesianChartTestCase> {
  return testCases.flatMap((testCase) => [testCase, makeCompact(testCase)]);
}

export function onlyCompact(
  testCases: ReadonlyArray<CartesianChartTestCase>,
): ReadonlyArray<CartesianChartTestCase> {
  return testCases.map(makeCompact);
}

export const ComposedChartCase: CartesianChartTestCase = {
  ChartElement: (props) => <ComposedChart width={500} height={500} {...props} />,
  testName: "ComposedChart",
  tooltipIndex: "0",
};

export const AreaChartCase: CartesianChartTestCase = {
  ChartElement: (props) => <AreaChart width={500} height={500} {...props} />,
  testName: "AreaChart",
  tooltipIndex: "0",
};

export const LineChartCase: CartesianChartTestCase = {
  ChartElement: (props) => <LineChart width={500} height={500} {...props} />,
  testName: "LineChart",
  tooltipIndex: "0",
};

export const BarChartCase: CartesianChartTestCase = {
  ChartElement: (props) => <BarChart width={500} height={500} {...props} />,
  testName: "BarChart",
  tooltipIndex: "0",
};

export const ScatterChartCase: CartesianChartTestCase = {
  ChartElement: (props) => (
    <ScatterChart width={500} height={500} {...props}>
      <Scatter />
    </ScatterChart>
  ),
  testName: "ScatterChart",
  tooltipIndex: "0",
};

export const FunnelChartCase: CartesianChartTestCase = {
  ChartElement: (props) => <FunnelChart width={500} height={500} {...props} />,
  testName: "FunnelChart",
  tooltipIndex: "0",
};

export const TreemapChartCase: CartesianChartTestCase = {
  ChartElement: (props) => {
    const rest = omit(props, "data");
    return (
      <Treemap
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
        width={500}
        height={500}
        data={exampleTreemapData}
        {...rest}
      />
    );
  },
  testName: "Treemap",
  tooltipIndex: "children[0]children[0]",
};

export const SankeyChartCase: CartesianChartTestCase = {
  ChartElement: (props) => {
    const rest = omit(props, "data");
    return <Sankey width={400} height={400} {...rest} data={exampleSankeyData} />;
  },
  testName: "Sankey",
  tooltipIndex: "0",
};

export const SunburstChartCase: CartesianChartTestCase = {
  ChartElement: (props) => {
    const rest = omit(props, "data");
    return <SunburstChart width={500} height={500} {...rest} data={exampleSunburstData} />;
  },
  testName: "Sunburst",
  tooltipIndex: "0",
};

// Bar.spec's matrix: ComposedChart accepts <Bar>, so the "must not render" set is
// only the non-composed cartesian charts. Keep this list unchanged.
// The full set of cartesian charts used by `allCartesianChartsExcept` (Area.spec's
// render-gate matrix). Includes the dedicated AreaChart/LineChart cases.
const allCartesianChartCases: ReadonlyArray<CartesianChartTestCase> = [
  ComposedChartCase,
  AreaChartCase,
  LineChartCase,
  BarChartCase,
  ScatterChartCase,
  FunnelChartCase,
];

export const allCharts: ReadonlyArray<CartesianChartTestCase> = [
  ...allCartesianChartCases,
  TreemapChartCase,
  SankeyChartCase,
  SunburstChartCase,
];

/** Cartesian charts EXCEPT the given exceptions (recharts allCartesianChartsExcept). */
export function allCartesianChartsExcept(
  exceptions: ReadonlyArray<CartesianChartTestCase>,
): ReadonlyArray<CartesianChartTestCase> {
  return allCartesianChartCases.filter(
    (testCase) => !exceptions.some((e) => e.testName === testCase.testName),
  );
}
