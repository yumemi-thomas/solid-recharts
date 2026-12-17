// Ported from recharts 3.8.1 test/component/Cursor.spec.tsx (commit 7a23854).
//
// Harness adaptations: React render → Solid render(() => …); standalone renders
// pass `zIndex={0}` to opt out of the default z-index portal (exactly as the
// reference spec does — no portal targets exist outside a real chart surface).
// A custom cursor is a function here, because Solid cannot clone an element.
import { PolarChart } from "../../src/chart/PolarChart";
import { CartesianChart } from "../../src/chart/CartesianChart";
import { describe, expect, it, vi } from "vitest";
import { createEffect, createSignal, flush } from "solid-js";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import {
  Cursor,
  CursorInternal,
  type CursorConnectedProps,
  type CursorProps,
  type CustomCursorProps,
} from "../../src/component/Cursor";
import { Line, LineChart, Radar, RadarChart, RadialBar, RadialBarChart, Tooltip } from "../../src";
import { DefaultZIndexes } from "../../src/zIndex/DefaultZIndexes";
import { PageData } from "../_data";
import { showTooltip } from "./Tooltip/tooltipTestHelpers";
import {
  lineChartMouseHoverTooltipSelector,
  radialBarChartMouseHoverTooltipSelector,
} from "./Tooltip/tooltipMouseHoverSelectors";
import { assertNotNull } from "../helper/assertNotNull";
import type { RechartsRootState } from "../../src/state/store";
import { RechartsStoreProvider } from "../../src/state/RechartsStoreProvider";
import { arrayTooltipSearcher } from "../../src/state/optionsSlice";
import { produceState } from "../helper/produceState";
import { emptyOffset } from "../helper/offsetHelpers";
import type { TooltipPayload } from "../../src/state/tooltipSlice";

const defaultProps: CursorProps = {
  cursor: true,
  tooltipEventType: "axis",
  coordinate: undefined,
  payload: [],
  index: "0",
};

const baseCoord = { x: 0, y: 0 };

const connectedProps: CursorConnectedProps = {
  chartName: "",
  layout: "vertical",
  offset: emptyOffset,
  tooltipAxisBandSize: 0,
  ...defaultProps,
};

const preloadedState: Partial<RechartsRootState> = {
  options: {
    chartName: "",
    tooltipPayloadSearcher: arrayTooltipSearcher,
    eventEmitter: undefined,
    defaultTooltipEventType: "axis",
  },
};

const preloadedRadialState: Partial<RechartsRootState> = produceState((draft) => {
  draft.layout.layoutType = "radial";
  draft.layout.margin = { top: 11, right: 22, bottom: 33, left: 4 };
  draft.tooltip.itemInteraction.hover.active = true;
});

describe("Cursor", () => {
  describe("Internal component", () => {
    it("should render rectangle cursor for bar chart", () => {
      const props: CursorConnectedProps = {
        ...connectedProps,
        layout: "horizontal",
        tooltipAxisBandSize: 1,
        chartName: "BarChart",
        offset: emptyOffset,
        coordinate: baseCoord,
      };
      const { container } = render(() => (
        <svg width={100} height={100}>
          <CursorInternal {...props} zIndex={0} />
        </svg>
      ));
      const cursor = container.querySelector(".recharts-rectangle");
      assertNotNull(cursor);
      expect(cursor).toBeVisible();
    });

    it("should render sector cursor for radial layout charts", () => {
      const coordinate = { endAngle: 2, radius: 1, startAngle: 1, x: 0, y: 0 };
      const props: CursorConnectedProps = {
        ...connectedProps,
        chartName: "",
        offset: emptyOffset,
        tooltipAxisBandSize: 0,
        layout: "radial",
        coordinate,
      };
      const { container } = render(() => (
        <svg width={100} height={100}>
          <CursorInternal {...props} coordinate={coordinate} zIndex={0} />
        </svg>
      ));
      const cursor = container.querySelector(".recharts-sector");
      assertNotNull(cursor);
      expect(cursor).toBeVisible();
    });

    it("should render a custom cursor", () => {
      function MyCustomCursor() {
        return <p>I am a cursor.</p>;
      }
      render(() => (
        <svg width={100} height={100}>
          <CursorInternal {...connectedProps} cursor={MyCustomCursor} coordinate={baseCoord} />
        </svg>
      ));
      expect(screen.getByText("I am a cursor.")).toBeVisible();
    });
  });

  describe("Connected component", () => {
    it("should render curve cursor by default", () => {
      const { container } = render(() => (
        <RechartsStoreProvider preloadedState={preloadedState}>
          <svg width={100} height={100}>
            <Cursor {...defaultProps} coordinate={baseCoord} zIndex={0} />
          </svg>
        </RechartsStoreProvider>
      ));
      const cursor = container.querySelector(".recharts-curve");
      assertNotNull(cursor);
      expect(cursor).toBeVisible();
    });

    it("should render cross cursor for scatter chart", () => {
      const preloadedScatterState: Partial<RechartsRootState> = produceState((draft) => {
        draft.options.chartName = "ScatterChart";
        draft.options.tooltipPayloadSearcher = arrayTooltipSearcher;
        draft.tooltip.itemInteraction.hover.active = true;
      });
      const { container } = render(() => (
        <RechartsStoreProvider preloadedState={preloadedScatterState}>
          <svg width={100} height={100}>
            <Cursor {...defaultProps} coordinate={baseCoord} zIndex={0} />
          </svg>
        </RechartsStoreProvider>
      ));
      const cursor = container.querySelector(".recharts-cross");
      assertNotNull(cursor);
      expect(cursor).toBeVisible();
    });

    it("should render sector cursor for radial layout charts", () => {
      const coordinate = { endAngle: 2, radius: 1, startAngle: 1, x: 0, y: 0 };
      const payload: TooltipPayload = [{ value: "test", name: "test", graphicalItemId: "foo" }];
      const { container } = render(() => (
        <RechartsStoreProvider preloadedState={preloadedRadialState}>
          <svg width={100} height={100}>
            <Cursor {...defaultProps} coordinate={coordinate} payload={payload} zIndex={0} />
          </svg>
        </RechartsStoreProvider>
      ));
      const cursor = container.querySelector(".recharts-sector");
      assertNotNull(cursor);
      expect(cursor).toBeVisible();
    });

    it("should render a custom cursor", () => {
      function MyCustomCursor() {
        return <p>I am a cursor.</p>;
      }
      render(() => (
        <RechartsStoreProvider preloadedState={preloadedState}>
          <svg width={100} height={100}>
            <Cursor {...defaultProps} cursor={MyCustomCursor} coordinate={baseCoord} zIndex={0} />
          </svg>
        </RechartsStoreProvider>
      ));
      expect(screen.getByText("I am a cursor.")).toBeVisible();
    });

    it("should pass the props of the default cursor to a custom cursor, and update them", () => {
      const received: CustomCursorProps[] = [];
      const MyCustomCursor = (props: CustomCursorProps) => {
        createEffect(
          () => ({ ...props }),
          (value) => {
            received.push(value);
          },
        );
        return <g class={props.class} />;
      };
      const [index, setIndex] = createSignal(0);
      const { container } = render(() => (
        <svg width={100} height={100}>
          <CursorInternal
            {...connectedProps}
            chartName="BarChart"
            layout="horizontal"
            offset={{ ...emptyOffset, left: 5, top: 7, width: 90, height: 80 }}
            tooltipAxisBandSize={20}
            cursor={MyCustomCursor}
            coordinate={{ x: 20 + index() * 20, y: 0 }}
            index={String(index())}
          />
        </svg>
      ));
      flush();
      const cursor = container.querySelector(".recharts-tooltip-cursor");
      assertNotNull(cursor);
      expect(received.at(-1)).toEqual({
        ...emptyOffset,
        left: 5,
        top: 7,
        class: "recharts-tooltip-cursor",
        fill: "#ccc",
        stroke: "#ccc",
        pointerEvents: "none",
        payload: [],
        payloadIndex: "0",
        x: 10,
        y: 7.5,
        width: 20,
        height: 79,
      });

      setIndex(1);
      flush();
      expect(received.at(-1)).toEqual(expect.objectContaining({ x: 30, payloadIndex: "1" }));
      expect(container.querySelector(".recharts-tooltip-cursor")).toBe(cursor);
    });
  });

  describe("zIndex", () => {
    it("should portal the line cursor at DefaultZIndexes.cursorLine by default in a chart", () => {
      const { container } = render(() => (
        <LineChart width={400} height={400} data={PageData}>
          <Line dataKey="uv" isAnimationActive={false} />
          <Tooltip />
        </LineChart>
      ));
      showTooltip(container, lineChartMouseHoverTooltipSelector);

      const portal = container.querySelector(
        `.recharts-zIndex-layer_${DefaultZIndexes.cursorLine}`,
      );
      assertNotNull(portal);
      expect(portal.querySelector(".recharts-tooltip-cursor")).not.toBeNull();
    });

    it("should portal the cursor into the requested z-index portal when zIndex is set", () => {
      const { container } = render(() => (
        <LineChart width={400} height={400} data={PageData}>
          <Line dataKey="uv" isAnimationActive={false} />
          <Cursor {...defaultProps} coordinate={{ x: 100, y: 100 }} zIndex={1234} />
        </LineChart>
      ));
      flush();

      const portal = container.querySelector(".recharts-zIndex-layer_1234");
      assertNotNull(portal);
      expect(portal.querySelector(".recharts-tooltip-cursor")).not.toBeNull();
    });
  });
});

it("renders a custom polar cursor for a synced cartesian coordinate without line points", () => {
  const data = [{ y: 3 }, { y: 7 }, { y: 9 }];
  mockGetBoundingClientRect({ width: 400, height: 300 });
  const { container } = render(() => (
    <>
      <RadarChart width={400} height={300} data={data} syncId="cursor">
        <Radar dataKey="y" isAnimationActive={false} />
        <Tooltip
          cursor={(p) => (
            <text class="synced">
              {String(p.payloadIndex)}-{String(p.points?.length)}
            </text>
          )}
        />
      </RadarChart>
      <LineChart width={400} height={300} data={data} syncId="cursor">
        <Line dataKey="y" isAnimationActive={false} />
        <Tooltip />
      </LineChart>
    </>
  ));
  const source = container.querySelectorAll(".recharts-wrapper")[1];
  assertNotNull(source);
  fireEvent.mouseMove(source, { clientX: 190, clientY: 140 });
  vi.runOnlyPendingTimers();
  flush();
  expect(container.querySelector(".recharts-tooltip-wrapper")).toHaveTextContent("y : 7");
  expect(container.querySelector(".synced")).toHaveTextContent("1-undefined");
});

it("draws a default curve for a custom axis chart with no shape configuration", () => {
  const { container } = render(() => (
    <CartesianChart
      chartName="CustomChart"
      defaultTooltipEventType="axis"
      validateTooltipEventTypes={["axis"]}
      tooltipPayloadSearcher={arrayTooltipSearcher}
      categoricalChartProps={{
        width: 400,
        height: 260,
        data: PageData,
        get children() {
          return (
            <>
              <Line dataKey="uv" isAnimationActive={false} />
              <Tooltip defaultIndex={1} isAnimationActive={false} />
            </>
          );
        },
      }}
    />
  ));
  flush();
  expect(container.querySelector(".recharts-tooltip-item")).toBeVisible();
  expect(container.querySelector(".recharts-tooltip-cursor.recharts-curve")).toBeVisible();
});

it("draws a default curve for a custom centric chart", () => {
  const { container } = render(() => (
    <PolarChart
      chartName="CustomChart"
      defaultTooltipEventType="axis"
      validateTooltipEventTypes={["axis"]}
      tooltipPayloadSearcher={arrayTooltipSearcher}
      categoricalChartProps={{
        layout: "centric",
        width: 400,
        height: 300,
        startAngle: 90,
        endAngle: -270,
        data: PageData,
        get children() {
          return (
            <>
              <Radar dataKey="uv" isAnimationActive={false} />
              <Tooltip defaultIndex={1} isAnimationActive={false} />
            </>
          );
        },
      }}
    />
  ));
  flush();
  expect(container.querySelector(".recharts-tooltip-item")).toBeVisible();
  expect(container.querySelector(".recharts-tooltip-cursor.recharts-curve")).toBeVisible();
});

// Only the polar charts carry the Sector cursor shape (recharts draws it for a polar coordinate in a radial
// layout, Cursor.tsx:124-134, which only a polar chart produces: polarAxisSelectors.ts:157-174).
it("draws the default sector cursor in a RadialBarChart", () => {
  mockGetBoundingClientRect({ width: 100, height: 100 });
  const { container } = render(() => (
    <RadialBarChart width={600} height={600} data={PageData} throttledEvents={[]}>
      <RadialBar dataKey="uv" isAnimationActive={false} />
      <Tooltip />
    </RadialBarChart>
  ));
  showTooltip(container, radialBarChartMouseHoverTooltipSelector);
  const cursor = container.querySelector(".recharts-tooltip-cursor");
  assertNotNull(cursor);
  expect(cursor).toHaveClass("recharts-sector");
});
