// Ported from recharts 3.8.1 test/component/Tooltip/Tooltip.content.spec.tsx.
//
// The function-form `content` receives the resolved tooltip prop bag; this spec
// asserts on that bag at hover time. Harness adaptations: React render → Solid
// render via createSelectorTestCase; `content` is called with a single argument
// (no React ref), so the trailing `expect.any(Object)` ref is dropped.
// The number of calls is not compared: it counts React renders.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import type { Mock } from "vitest";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { PageData } from "../../_data";
import { Area, AreaChart, Tooltip } from "../../../src";
import type { TooltipContentProps } from "../../../src/component/Tooltip";
import { showTooltip } from "./tooltipTestHelpers";
import { areaChartMouseHoverTooltipSelector } from "./tooltipMouseHoverSelectors";
import { mockGetBoundingClientRect } from "../../helper/mockGetBoundingClientRect";

const commonChartProps = {
  width: 400,
  height: 400,
};

describe("Tooltip.content", () => {
  const spy: Mock<(props: TooltipContentProps) => null> = vi.fn(() => null);

  beforeEach(() => {
    mockGetBoundingClientRect({ width: 100, height: 100 });
    spy.mockClear();
  });

  const renderTestCase = createSelectorTestCase((props) => (
    <AreaChart {...commonChartProps} data={PageData}>
      <Area dataKey="uv" unit="kg" id="area-uv" />
      <Area dataKey="pv" unit="$$$" name="My custom name" id="area-pv" />
      <Area dataKey="amt" id="area-amt" />
      <Tooltip content={spy} />
      {props.children}
    </AreaChart>
  ));

  it("should be called and receive payload before any user interactions", () => {
    expect(spy).toHaveBeenCalledTimes(0);
    renderTestCase();
    expect(spy.mock.lastCall?.[0]).toEqual({
      accessibilityLayer: true,
      active: false,
      activeIndex: null,
      allowEscapeViewBox: {
        x: false,
        y: false,
      },
      animationDuration: 400,
      animationEasing: "ease",
      axisId: 0,
      content: spy,
      contentStyle: {},
      coordinate: undefined,
      cursor: true,
      filterNull: true,
      includeHidden: false,
      isAnimationActive: "auto",
      itemSorter: "name",
      itemStyle: {},
      label: undefined,
      labelStyle: {},
      offset: 10,
      payload: [],
      reverseDirection: {
        x: false,
        y: false,
      },
      separator: " : ",
      trigger: "hover",
      useTranslate3d: false,
      wrapperStyle: {},
    });
  });

  it("tracks keys added to and removed from a dynamic spread", () => {
    const [extra, setExtra] = createSignal<{ labelClass?: string }>({});
    render(() => (
      <AreaChart {...commonChartProps} data={PageData}>
        <Area dataKey="uv" isAnimationActive={false} />
        <Tooltip content={spy} {...extra()} />
      </AreaChart>
    ));
    flush();
    const latest = () => spy.mock.lastCall?.[0];
    expect(latest()).not.toHaveProperty("labelClass");
    setExtra({ labelClass: "first" });
    flush();
    expect(latest()).toHaveProperty("labelClass", "first");
    setExtra({ labelClass: "second" });
    flush();
    expect(latest()).toHaveProperty("labelClass", "second");
    setExtra({});
    flush();
    expect(latest()).not.toHaveProperty("labelClass");
    expect(latest()).not.toHaveProperty("children");
    expect(Object.getOwnPropertySymbols(latest() ?? {})).toEqual([]);
  });

  it("should render a content element as it is, and keep it on hover", () => {
    const { container } = createSelectorTestCase((props) => (
      <AreaChart {...commonChartProps} data={PageData}>
        <Area dataKey="uv" />
        <Tooltip content={<div data-testid="custom-tooltip">custom</div>} />
        {props.children}
      </AreaChart>
    ))();
    const element = container.querySelector(".recharts-tooltip-wrapper > div");
    expect(element).toHaveTextContent("custom");
    showTooltip(container, areaChartMouseHoverTooltipSelector);
    expect(container.querySelector(".recharts-tooltip-wrapper > div")).toBe(element);
    expect(container.querySelectorAll("[data-testid=custom-tooltip]")).toHaveLength(1);
  });

  it("should be called and receive payload on hover", () => {
    const { container } = renderTestCase();
    showTooltip(container, areaChartMouseHoverTooltipSelector);

    // Assert on the first argument only: Solid's JSX runtime appends a resolver
    // argument when a function child is materialized, which is not part of the
    // recharts contract (React passes a ref as the 2nd arg, also dropped here).
    expect(spy.mock.calls.at(-1)?.[0]).toEqual({
      accessibilityLayer: true,
      active: true,
      activeIndex: "2",
      allowEscapeViewBox: { x: false, y: false },
      animationDuration: 400,
      animationEasing: "ease",
      axisId: 0,
      content: spy,
      contentStyle: {},
      coordinate: { x: 161, y: 200 },
      cursor: true,
      filterNull: true,
      includeHidden: false,
      isAnimationActive: "auto",
      itemSorter: "name",
      itemStyle: {},
      label: 2,
      labelStyle: {},
      offset: 10,
      payload: [
        {
          color: "#3182bd",
          dataKey: "uv",
          fill: "#3182bd",
          graphicalItemId: "area-uv",
          hide: false,
          name: "uv",
          nameKey: undefined,
          payload: { amt: 2400, name: "Page C", pv: 1398, uv: 300 },
          stroke: "#3182bd",
          strokeWidth: 1,
          type: undefined,
          unit: "kg",
          value: 300,
        },
        {
          color: "#3182bd",
          dataKey: "pv",
          fill: "#3182bd",
          graphicalItemId: "area-pv",
          hide: false,
          name: "My custom name",
          nameKey: undefined,
          payload: { amt: 2400, name: "Page C", pv: 1398, uv: 300 },
          stroke: "#3182bd",
          strokeWidth: 1,
          type: undefined,
          unit: "$$$",
          value: 1398,
        },
        {
          color: "#3182bd",
          dataKey: "amt",
          fill: "#3182bd",
          graphicalItemId: "area-amt",
          hide: false,
          name: "amt",
          nameKey: undefined,
          payload: { amt: 2400, name: "Page C", pv: 1398, uv: 300 },
          stroke: "#3182bd",
          strokeWidth: 1,
          type: undefined,
          unit: undefined,
          value: 2400,
        },
      ],
      reverseDirection: { x: false, y: false },
      separator: " : ",
      trigger: "hover",
      useTranslate3d: false,
      wrapperStyle: {},
    });
  });
});

it("forwards the supplied class names to the default tooltip and its label", () => {
  const { container } = render(() => (
    <AreaChart {...commonChartProps} data={PageData}>
      <Area dataKey="uv" isAnimationActive={false} />
      <Tooltip defaultIndex={0} wrapperClass="outer" labelClass="heading" />
    </AreaChart>
  ));
  expect(container.querySelector(".recharts-default-tooltip")).toHaveClass("outer");
  expect(container.querySelector(".recharts-tooltip-label")).toHaveClass("heading");
});

it("passes explicitly configured tooltip options to custom content", () => {
  const portal = document.createElement("div");
  const spy: Mock<(props: TooltipContentProps) => null> = vi.fn(() => null);
  render(() => (
    <AreaChart {...commonChartProps} data={PageData}>
      <Area dataKey="uv" isAnimationActive={false} />
      <Tooltip
        defaultIndex={0}
        shared
        portal={portal}
        wrapperClass="outer"
        labelClass="heading"
        content={spy}
      />
    </AreaChart>
  ));
  expect(spy.mock.lastCall?.[0]).toMatchObject({
    defaultIndex: 0,
    shared: true,
    portal,
    wrapperClass: "outer",
    labelClass: "heading",
  });
});

it("preserves supplied custom keys and omits absent optional keys in the content props", () => {
  const spy: Mock<(props: TooltipContentProps) => null> = vi.fn(() => null);
  render(() => (
    <AreaChart {...commonChartProps} data={PageData}>
      <Area dataKey="uv" isAnimationActive={false} />
      <Tooltip data-series="blue" content={spy} />
    </AreaChart>
  ));
  const props = spy.mock.lastCall?.[0];
  expect.soft(props).toHaveProperty("data-series", "blue");
  expect.soft(props).not.toHaveProperty("shared");
  expect(Object.getOwnPropertySymbols(props ?? {})).toEqual([]);
});
