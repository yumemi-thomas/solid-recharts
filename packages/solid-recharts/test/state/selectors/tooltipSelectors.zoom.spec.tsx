// Ported from recharts 3.11.3 test/state/selectors/tooltipSelectors.zoom.spec.tsx.
// Harness changes: the probe component hands out the store and accessors instead of spying on every render.
import type { JSX } from "@solidjs/web";
import { flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Bar, BarChart, Pie, PieChart, Tooltip, XAxis, YAxis } from "../../../src";
import { dispatchExternalEvent } from "../../../src/state/externalEventsMiddleware";
import { useAppStore } from "../../../src/state/hooks";
import { selectChartOffsetInternal } from "../../../src/state/selectors/selectChartOffsetInternal";
import {
  selectActiveTooltipCoordinate,
  selectTooltipAxisScale,
  selectTooltipAxisTicks,
  selectTooltipPointerCoordinate,
} from "../../../src/state/selectors/tooltipSelectors";
import type { RechartsStore } from "../../../src/state/store";
import type {
  CartesianLayout,
  ChartOffsetInternal,
  Coordinate,
  PolarCoordinate,
  TickItem,
} from "../../../src/util/types";
import { assertNotNull } from "../../helper/assertNotNull";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { useAppSelectorWithStableTest } from "../../helper/selectorTestHelpers";

const cartesianData = [
  { name: "A", value: 10 },
  { name: "B", value: 20 },
  { name: "C", value: 30 },
  { name: "D", value: 40 },
];

const pieData = [
  { name: "A", value: 1 },
  { name: "B", value: 2 },
  { name: "C", value: 3 },
];

type Probes = {
  store: RechartsStore;
  ticks: () => ReadonlyArray<TickItem> | undefined;
  offset: () => ChartOffsetInternal | undefined;
  pointer: () => Coordinate | PolarCoordinate | undefined;
};

type Wrapper = (props: { children: JSX.Element }) => JSX.Element;

/** Creates a component that collects its probes, and a function that returns them after the render. */
function createProbes(): [component: () => JSX.Element, getProbes: () => Probes] {
  let probes: Probes | undefined;
  function SelectorProbes(): JSX.Element {
    const store = useAppStore();
    assertNotNull(store);
    probes = {
      store,
      ticks: useAppSelectorWithStableTest(selectTooltipAxisTicks),
      offset: useAppSelectorWithStableTest(selectChartOffsetInternal),
      pointer: useAppSelectorWithStableTest(selectTooltipPointerCoordinate),
    };
    return null;
  }
  return [
    SelectorProbes,
    () => {
      assertNotNull(probes);
      return probes;
    },
  ];
}

function createCartesianChart(
  layout: CartesianLayout,
  defaultIndex: number | undefined,
  SelectorProbes: () => JSX.Element,
): Wrapper {
  return (props) => (
    <BarChart
      width={320}
      height={240}
      layout={layout}
      data={cartesianData}
      margin={{ top: 10, right: 20, bottom: 30, left: 40 }}
    >
      {layout === "horizontal" ? <XAxis dataKey="name" /> : <XAxis type="number" dataKey="value" />}
      {layout === "horizontal" ? <YAxis /> : <YAxis type="category" dataKey="name" />}
      <Bar dataKey="value" />
      <Tooltip defaultIndex={defaultIndex} />
      <SelectorProbes />
      {props.children}
    </BarChart>
  );
}

function createPieChart(SelectorProbes: () => JSX.Element): Wrapper {
  return (props) => (
    <PieChart width={320} height={240} margin={{ top: 10, right: 20, bottom: 30, left: 40 }}>
      <Pie data={pieData} dataKey="value" nameKey="name" />
      <Tooltip defaultIndex={1} />
      <SelectorProbes />
      {props.children}
    </PieChart>
  );
}

function getLastValue<T>(spy: { mock: { calls: ReadonlyArray<ReadonlyArray<T | undefined>> } }): T {
  const call = spy.mock.calls[spy.mock.calls.length - 1];
  const value = call?.[0];
  assertNotNull(value);
  return value;
}

function settle(): void {
  flush();
  vi.runOnlyPendingTimers();
  flush();
}

describe("tooltip selectors with zoom", () => {
  it("applies the x viewport to a horizontal tooltip scale", () => {
    const [SelectorProbes, getProbes] = createProbes();
    const renderTestCase = createSelectorTestCase(
      createCartesianChart("horizontal", undefined, SelectorProbes),
    );
    const { spy } = renderTestCase(selectTooltipAxisScale);
    const fullScale = getLastValue(spy);

    getProbes().store.actions.zoom.setAxisViewport({
      dimension: "x",
      viewport: { startRatio: 0.25, endRatio: 0.75 },
    });
    settle();

    const zoomedScale = getLastValue(spy);
    const fullRange = fullScale.range();
    const zoomedRange = zoomedScale.range();
    expect(zoomedRange[1] - zoomedRange[0]).toBeCloseTo((fullRange[1] - fullRange[0]) * 2);
  });

  it("applies the y viewport to a vertical tooltip scale", () => {
    const [SelectorProbes, getProbes] = createProbes();
    const renderTestCase = createSelectorTestCase(
      createCartesianChart("vertical", undefined, SelectorProbes),
    );
    const { spy } = renderTestCase(selectTooltipAxisScale);
    const fullScale = getLastValue(spy);

    getProbes().store.actions.zoom.setAxisViewport({
      dimension: "y",
      viewport: { startRatio: 0.25, endRatio: 0.75 },
    });
    settle();

    const zoomedScale = getLastValue(spy);
    const fullRange = fullScale.range();
    const zoomedRange = zoomedScale.range();
    expect(zoomedRange[1] - zoomedRange[0]).toBeCloseTo((fullRange[1] - fullRange[0]) * 2);
  });

  it("keeps the stored perpendicular coordinate while following a zoomed horizontal index", () => {
    const [SelectorProbes, getProbes] = createProbes();
    const renderTestCase = createSelectorTestCase(
      createCartesianChart("horizontal", undefined, SelectorProbes),
    );
    const { spy } = renderTestCase(selectTooltipPointerCoordinate);
    const stored = { x: 17, y: 83 };

    const { store, ticks } = getProbes();
    store.actions.zoom.setAxisViewport({
      dimension: "x",
      viewport: { startRatio: 0.25, endRatio: 0.75 },
    });
    store.actions.tooltip.setMouseOverAxisIndex({
      activeIndex: "1",
      activeDataKey: undefined,
      activeCoordinate: stored,
    });
    settle();

    const activeTick = ticks()?.find((tick) => tick.index === 1);
    assertNotNull(activeTick);
    expect(getLastValue(spy)).toEqual({ x: activeTick.coordinate, y: stored.y });
  });

  it("keeps the stored perpendicular coordinate while following a zoomed vertical index", () => {
    const [SelectorProbes, getProbes] = createProbes();
    const renderTestCase = createSelectorTestCase(
      createCartesianChart("vertical", undefined, SelectorProbes),
    );
    const { spy } = renderTestCase(selectTooltipPointerCoordinate);
    const stored = { x: 71, y: 19 };

    const { store, ticks } = getProbes();
    store.actions.zoom.setAxisViewport({
      dimension: "y",
      viewport: { startRatio: 0.25, endRatio: 0.75 },
    });
    store.actions.tooltip.setMouseOverAxisIndex({
      activeIndex: "2",
      activeDataKey: undefined,
      activeCoordinate: stored,
    });
    settle();

    const activeTick = ticks()?.find((tick) => tick.index === 2);
    assertNotNull(activeTick);
    expect(getLastValue(spy)).toEqual({ x: stored.x, y: activeTick.coordinate });
  });

  it("falls back to the default index coordinate without stored interaction coordinates", () => {
    const [SelectorProbes, getProbes] = createProbes();
    const renderTestCase = createSelectorTestCase(
      createCartesianChart("horizontal", 2, SelectorProbes),
    );
    const { spy } = renderTestCase(selectTooltipPointerCoordinate);

    const { ticks, offset } = getProbes();
    const activeTick = ticks()?.find((tick) => tick.index === 2);
    assertNotNull(activeTick);
    const chartOffset = offset();
    assertNotNull(chartOffset);
    expect(getLastValue(spy)).toEqual({
      x: activeTick.coordinate,
      y: (chartOffset.top + 240) / 2,
    });
  });

  it("projects camera-chart tooltip coordinates through the uniform zoom viewport", () => {
    const [SelectorProbes, getProbes] = createProbes();
    const renderTestCase = createSelectorTestCase(createPieChart(SelectorProbes));
    const { spy } = renderTestCase(selectActiveTooltipCoordinate);

    const { store, pointer, offset } = getProbes();
    store.actions.zoom.setZoom({
      x: { startRatio: 0.25, endRatio: 0.75 },
      y: { startRatio: 0.25, endRatio: 0.75 },
    });
    settle();

    const raw = pointer();
    assertNotNull(raw);
    const chartOffset = offset();
    assertNotNull(chartOffset);
    const projected = getLastValue(spy);
    const expectedX = chartOffset.left + (raw.x - chartOffset.left - chartOffset.width * 0.25) * 2;
    const expectedY = chartOffset.top + (raw.y - chartOffset.top - chartOffset.height * 0.25) * 2;

    expect(projected?.x).toBeCloseTo(expectedX);
    expect(projected?.y).toBeCloseTo(expectedY);

    const handler = vi.fn();
    dispatchExternalEvent(store, { reactEvent: new MouseEvent("mousemove"), handler });
    settle();
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ activeCoordinate: projected }),
      expect.objectContaining({ type: "mousemove" }),
    );
  });
});
