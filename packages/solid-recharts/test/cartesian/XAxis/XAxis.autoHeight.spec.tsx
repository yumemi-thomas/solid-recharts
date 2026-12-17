// Port of recharts 3.11.3 test/cartesian/XAxis/XAxis.autoHeight.spec.tsx.
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { Bar, BarChart, XAxis } from "../../../src";
import { assertNotNull } from "../../helper/assertNotNull";
import { mockGetBoundingClientRect } from "../../helper/mockGetBoundingClientRect";
import { getCalculatedXAxisHeight } from "../../../src/util/XAxisUtils";

const data = [
  { name: "Page A", amt: 2400 },
  { name: "Page B", amt: 1398 },
  { name: "Page C", amt: 9800 },
];

describe('<XAxis height="auto" />', () => {
  it("should render the x-axis with the given numeric height", () => {
    const { container } = render(() => (
      <BarChart width={100} height={100} data={data}>
        <XAxis height={40} />
        <Bar dataKey="amt" />
      </BarChart>
    ));
    flush();
    const xAxis = container.querySelector(".xAxis");
    assertNotNull(xAxis);
    expect(xAxis).toBeVisible();
    expect(xAxis.querySelector("line")).toHaveAttribute("height", "40");
  });

  it('should render x-axis with dynamically calculated height when height="auto"', () => {
    mockGetBoundingClientRect({ width: 30, height: 80 });
    const { container } = render(() => (
      <BarChart width={400} height={300} data={data}>
        <XAxis dataKey="name" height="auto" />
        <Bar dataKey="amt" />
      </BarChart>
    ));
    flush();

    const tickElements = container.querySelectorAll(".recharts-cartesian-axis-tick-value");
    const calculatedHeight = getCalculatedXAxisHeight({
      ticks: tickElements,
      tickSize: 6,
      tickMargin: 2,
      label: undefined,
      labelGapWithTick: 5,
    });
    expect(calculatedHeight).toBe(88);
    const xAxis = container.querySelector(".xAxis");
    assertNotNull(xAxis);
    expect(xAxis.querySelector("line")).toHaveAttribute("height", "88");
  });

  it("should render x-axis with dynamically calculated height even after starting from empty data", () => {
    mockGetBoundingClientRect({ width: 30, height: 80 });

    const [chartData, setChartData] = createSignal<typeof data>([]);
    const { container } = render(() => (
      <BarChart width={400} height={300} data={chartData()}>
        <XAxis dataKey="name" height="auto" />
        <Bar dataKey="amt" />
      </BarChart>
    ));
    setChartData(data);
    flush();

    const tickElements = container.querySelectorAll(".recharts-cartesian-axis-tick-value");
    expect(tickElements).toHaveLength(3);

    const xAxis = container.querySelector(".xAxis");
    assertNotNull(xAxis);
    const xAxisLine = xAxis.querySelector("line");

    expect(xAxisLine).toHaveAttribute("height", "88"); // 80 height + 6 tick size + 2 tick margin
  });
});
