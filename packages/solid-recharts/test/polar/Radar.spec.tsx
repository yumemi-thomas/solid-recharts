// Ported from recharts 3.8.1 test/polar/Radar.spec.tsx (commit 7a23854).
//
// Only the triage-approved impl-ready cases are ported here. The polygon
// geometry tests inline the golden `d` (recharts' `expectRadarPolygons` value)
// because the port has no `expectRadarPolygons` helper. `flush()` because Radar
// registers via an effect and points compute from the store.
import { createEffect, createSignal, flush, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, it, vi } from "vitest";
import {
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RechartsThemeProvider,
} from "../../src";
import type { RadarProps } from "../../src";
import type { RadarComposedData, RadarShapeProps } from "../../src/polar/Radar";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { useAppSelector } from "../../src/state/hooks";
import { selectPolarItemsSettings } from "../../src/state/selectors/polarSelectors";
import { exampleRadarData } from "../_data";
import type { RadarSettings } from "../../src/state/types/RadarSettings";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { expectLastCalledWith } from "../helper/expectLastCalledWith";
import { selectRadiusAxis } from "../../src/state/selectors/polarAxisSelectors";
import { selectPolarAngleAxisTicks } from "../../src/state/selectors/polarScaleSelectors";
import { selectRadarPoints } from "../../src/state/selectors/radarSelectors";
import { selectTooltipAxisTicks } from "../../src/state/selectors/tooltipSelectors";
import { expectRadarPolygons, getRadarDots } from "../helper/expectRadarPolygons";
import { assertNotNull } from "../helper/assertNotNull";
import type { TickItem } from "../../src/util/types";
import { defaultAxisId } from "../../src/state/cartesianAxisSlice";

const GOLDEN_RADAR_PATH =
  "M250,167.68L313.7527,186.2473L445.804,250L319.2965,319.2965L250,419.344L159.9146,340.0854L100.06,250L199.4136,199.4136L250,167.68Z";

describe("<Radar />", () => {
  describe("in simple chart with implicit axes", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <Radar dataKey="value" isAnimationActive={false} />
        {props.children}
      </RadarChart>
    ));

    it("should select radial axis settings", () => {
      const { spy } = renderTestCase((state) => selectRadiusAxis(state, defaultAxisId));
      expectLastCalledWith(spy, {
        allowDataOverflow: false,
        allowDecimals: false,
        allowDuplicatedCategory: true,
        dataKey: undefined,
        domain: undefined,
        id: 0,
        includeHidden: false,
        name: undefined,
        reversed: false,
        niceTicks: "auto",
        scale: "auto",
        tick: true,
        tickCount: 5,
        ticks: undefined,
        type: "number",
        unit: undefined,
      });
    });

    it("should render a polygon", () => {
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={exampleRadarData}>
          <Radar dataKey="value" isAnimationActive={false} />
        </RadarChart>
      ));
      flush();

      const polygon = container.querySelector(".recharts-radar-polygon path");
      expect(polygon?.getAttribute("d")).toBe(GOLDEN_RADAR_PATH);
      expect(polygon?.getAttribute("fill")).toBeNull();
      expect(polygon?.getAttribute("fill-opacity")).toBeNull();
    });
  });

  // Element/object-form shape/label/dot need React.cloneElement and are
  // PERMANENT-N/A; the FUNCTION form is portable and ported below.
  describe.each([
    {
      direction: "clockwise",
      startAngle: 90,
      endAngle: -270,
      expectedAngles: [90, 45, 0, -45, -90, -135, -180, -225],
      expectedPolygon:
        "M250,167.68L313.7527,186.2473L445.804,250L319.2965,319.2965L250,419.344L159.9146,340.0854L100.06,250L199.4136,199.4136L250,167.68Z",
    },
    {
      direction: "counter-clockwise",
      startAngle: -270,
      endAngle: 90,
      expectedAngles: [-270, -225, -180, -135, -90, -45, 0, 45],
      expectedPolygon:
        "M250,167.68L186.2473,186.2473L54.196,250L180.7035,319.2965L250,419.344L340.0854,340.0854L399.94,250L300.5864,199.4136L250,167.68Z",
    },
  ])(
    "in a chart rotating $direction",
    ({ startAngle, endAngle, expectedAngles, expectedPolygon }) => {
      const renderTestCase = createSelectorTestCase((props) => (
        <RadarChart
          width={500}
          height={500}
          data={exampleRadarData}
          startAngle={startAngle}
          endAngle={endAngle}
        >
          <PolarAngleAxis dataKey="name" />
          <Radar dataKey="value" id="radar-value" isAnimationActive={false} />
          {props.children}
        </RadarChart>
      ));

      it("should put every point on the angle axis tick that carries the same category", () => {
        const ticks: ReadonlyArray<TickItem> | undefined = renderTestCase((state) =>
          selectPolarAngleAxisTicks(state, "angleAxis", defaultAxisId, false),
        ).spy.mock.lastCall?.[0];
        const radarPoints: RadarComposedData | undefined = renderTestCase((state) =>
          selectRadarPoints(state, defaultAxisId, defaultAxisId, false, "radar-value"),
        ).spy.mock.lastCall?.[0];
        assertNotNull(ticks);
        assertNotNull(radarPoints);

        const expected = exampleRadarData.map((entry, index) => [
          entry.name,
          expectedAngles[index],
        ]);
        expect(ticks.map((tick) => [tick.value, tick.coordinate])).toEqual(expected);
        expect(radarPoints.points.map((point) => [point.name, point.angle])).toEqual(expected);
      });

      it("should put the first category on startAngle", () => {
        const ticks: ReadonlyArray<TickItem> | undefined = renderTestCase((state) =>
          selectPolarAngleAxisTicks(state, "angleAxis", defaultAxisId, false),
        ).spy.mock.lastCall?.[0];
        assertNotNull(ticks);

        expect(ticks[0]?.coordinate).toBe(startAngle);
      });

      it("should render a polygon", () => {
        const { container } = renderTestCase();

        expectRadarPolygons(container, [{ d: expectedPolygon, fill: null, fillOpacity: null }]);
      });
    },
  );

  describe("with a reversed angle axis", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <PolarAngleAxis dataKey="name" reversed />
        <Radar dataKey="value" isAnimationActive={false} />
        {props.children}
      </RadarChart>
    ));

    it("should give the tooltip the same ticks as the angle axis", () => {
      const axisTicks: ReadonlyArray<TickItem> | undefined = renderTestCase((state) =>
        selectPolarAngleAxisTicks(state, "angleAxis", defaultAxisId, false),
      ).spy.mock.lastCall?.[0];
      const tooltipTicks: ReadonlyArray<TickItem> | undefined =
        renderTestCase(selectTooltipAxisTicks).spy.mock.lastCall?.[0];
      assertNotNull(axisTicks);
      assertNotNull(tooltipTicks);

      const expected = exampleRadarData.map((entry, index) => [
        entry.name,
        [-270, -225, -180, -135, -90, -45, 0, 45][index],
      ]);
      expect(axisTicks.map((tick) => [tick.value, tick.coordinate])).toEqual(expected);
      expect(tooltipTicks.map((tick) => [tick.value, tick.coordinate])).toEqual(expected);
    });
  });

  it("Render customized shape when shape is set to be a function", () => {
    const CustomizedShape = (props: RadarShapeProps): JSX.Element => {
      const d = (): string =>
        props.points.reduce(
          (result, entry, index) =>
            result + (index ? `L${entry.x},${entry.y}` : `M${entry.x},${entry.y}`),
          "",
        );
      return <path d={d()} data-testid="customized-shape" />;
    };

    render(() => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <Radar dataKey="value" isAnimationActive={false} shape={CustomizedShape} />
      </RadarChart>
    ));
    flush();

    expect(screen.getAllByTestId("customized-shape")).toHaveLength(1);
  });

  it("does not pass dotFill to a custom shape function", () => {
    const receivedProps: Array<{ dotFill?: string }> = [];
    const CustomShape = (props: RadarShapeProps & { dotFill?: string }) => {
      receivedProps.push(props);
      return <path data-testid="customized-shape" data-dot-fill={props.dotFill} />;
    };

    const { container } = render(() => (
      <RechartsThemeProvider value={{ graphicalItems: [{ fill: "purple", stroke: "teal" }] }}>
        <RadarChart width={500} height={500} data={exampleRadarData}>
          <Radar dataKey="value" dot isAnimationActive={false} shape={CustomShape} />
        </RadarChart>
      </RechartsThemeProvider>
    ));

    expect(receivedProps).not.toHaveLength(0);
    receivedProps.forEach((props) => {
      expect(props).not.toHaveProperty("dotFill");
    });
    expect(screen.getByTestId("customized-shape")).not.toHaveAttribute("data-dot-fill");
    const dots = container.querySelectorAll(".recharts-radar-dot");
    expect(dots).not.toHaveLength(0);
    dots.forEach((dot) => {
      expect(dot).toHaveAttribute("fill", "teal");
    });
  });

  it("Render customized label when label is set to be a function", () => {
    const CustomizedLabel = (): JSX.Element => <text data-testid="customized-label">test</text>;

    render(() => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <Radar dataKey="value" isAnimationActive={false} label={CustomizedLabel} />
      </RadarChart>
    ));
    flush();

    expect(screen.getAllByTestId("customized-label")).toHaveLength(exampleRadarData.length);
  });

  it("Render customized dot when dot is set to be a function", () => {
    const CustomizedDot = (props: { cx?: number; cy?: number }): JSX.Element => (
      <circle cx={props.cx} cy={props.cy} r={10} data-testid="customized-dot" />
    );

    render(() => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <Radar dataKey="value" isAnimationActive={false} dot={CustomizedDot} />
      </RadarChart>
    ));
    flush();

    expect(screen.getAllByTestId("customized-dot")).toHaveLength(exampleRadarData.length);
  });

  // The reference titles this "react element" but the value is the FUNCTION form
  // (`dot={props => <.../>}`), which is portable; the true react-element form
  // (`dot={<Comp />}`) needs React.cloneElement and stays PERMANENT-N/A.
  it("Render customized dot when dot is set via an inline render function", () => {
    const CustomizedDot = (props: { cx?: number; cy?: number }): JSX.Element => (
      <circle cx={props.cx} cy={props.cy} r={10} data-testid="customized-dot" />
    );

    render(() => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <Radar
          dataKey="value"
          isAnimationActive={false}
          dot={(props) => <CustomizedDot {...props} />}
        />
      </RadarChart>
    ));
    flush();

    expect(screen.getAllByTestId("customized-dot")).toHaveLength(exampleRadarData.length);
  });

  it("should render Radar in a custom component", () => {
    const CustomRadar = (props: RadarProps) => {
      return <Radar {...props} />;
    };

    const { container } = render(() => (
      <RadarChart width={500} height={500} data={exampleRadarData}>
        <CustomRadar dataKey="value" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();

    const polygon = container.querySelector(".recharts-radar-polygon path");
    expect(polygon).not.toBeNull();
    expect(polygon?.getAttribute("d")).toBe(GOLDEN_RADAR_PATH);
    expect(polygon?.getAttribute("fill")).toBeNull();
  });

  it("Don't render polygon when data is empty", () => {
    const { container } = render(() => (
      <RadarChart width={500} height={500} data={[]}>
        <Radar dataKey="value" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-radar-polygon")).toHaveLength(0);
  });

  describe("events", () => {
    // PERMANENT-N/A: the onMouseEnter/onMouseLeave cases assert the full
    // InternalRadarProps payload via recharts' 2-arg props-first handler signature
    // (the port forwards single-arg event-only handlers onto the polygon path), and
    // every reference case is render-count coupled. The single-arg event-only
    // assertions below ARE portable.
    it("should fire onClick event when clicking on the radar polygon", () => {
      const handleClick = vi.fn();
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={exampleRadarData}>
          <Radar dataKey="value" isAnimationActive={false} onClick={handleClick} />
        </RadarChart>
      ));
      flush();

      const polygon = container.querySelector(".recharts-polygon");
      expect(polygon).not.toBeNull();
      fireEvent.click(polygon!);
      expect(handleClick).toHaveBeenCalled();
      expectLastCalledWith(handleClick, expect.objectContaining({ type: "click" }));
    });

    it("should fire onTouchMove and onTouchEnd events when touching the radar polygon", () => {
      const handleTouchMove = vi.fn();
      const handleTouchEnd = vi.fn();
      const { container } = render(() => (
        <RadarChart width={500} height={500} data={exampleRadarData}>
          <Radar
            dataKey="value"
            isAnimationActive={false}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          />
        </RadarChart>
      ));
      flush();

      const polygon = container.querySelector(".recharts-polygon");
      expect(polygon).not.toBeNull();
      fireEvent.touchMove(polygon!, { touches: [{ clientX: 200, clientY: 200 }] });
      expect(handleTouchMove).toHaveBeenCalled();
      expectLastCalledWith(handleTouchMove, expect.objectContaining({ type: "touchmove" }));

      fireEvent.touchEnd(polygon!);
      expect(handleTouchEnd).toHaveBeenCalled();
      expectLastCalledWith(handleTouchEnd, expect.objectContaining({ type: "touchend" }));
    });
  });

  describe("null values", () => {
    const data = [
      { subject: "Math", score: 80, range: [20, 80] },
      { subject: "Physics", score: 60, range: [30, 60] },
      { subject: "History", score: null, range: [null, 50] },
      { subject: "Art", score: 70, range: [40, 70] },
    ];

    function renderRadar(props: Partial<RadarProps>) {
      return render(() => (
        <RadarChart width={400} height={400} data={data}>
          <PolarAngleAxis dataKey="subject" />
          <PolarRadiusAxis domain={[0, 100]} />
          <Radar dataKey="score" dot isAnimationActive={false} {...props} />
        </RadarChart>
      ));
    }

    it("should leave a gap at a null value instead of drawing it at the center", () => {
      const { container } = renderRadar({ connectNulls: false });

      expectRadarPolygons(container, [
        { d: "M200,75.2L293.6,200M90.8,200L200,75.2", fill: "none", fillOpacity: null },
      ]);
      expect(getRadarDots(container)).toHaveLength(3);
    });

    it("should join the points around a null value when connectNulls is set", () => {
      const { container } = renderRadar({ connectNulls: true });

      expectRadarPolygons(container, [
        { d: "M200,75.2L293.6,200L90.8,200L200,75.2Z", fill: null, fillOpacity: null },
      ]);
      expect(getRadarDots(container)).toHaveLength(3);
    });

    it("should leave a gap in the base line at a null low value of a range", () => {
      const { container } = renderRadar({ dataKey: "range" });

      const path = container.querySelector(".recharts-radar-polygon .recharts-polygon path");
      assertNotNull(path);
      expect(path.getAttribute("d")).toBe(
        "M200,75.2L293.6,200L200,278L90.8,200L200,75.2L137.6,200M246.8,200L200,168.8L137.6,200",
      );
    });

    it("should not write NaN into the DOM for a null value with labels", () => {
      const { container } = renderRadar({ label: true });

      expect(container.innerHTML).not.toContain("NaN");
    });
  });

  describe("state integration", () => {
    it("should report its settings to Redux state, and remove it when removed from DOM", () => {
      const polarItemsSpy = vi.fn();
      const [showRadar, setShowRadar] = createSignal(true);
      const Comp = (): null => {
        const items = useAppSelector((state) => selectPolarItemsSettings(state, "angleAxis", 0));
        createEffect(
          () => items(),
          (v) => polarItemsSpy(v),
        );
        return null;
      };
      render(() => (
        <RadarChart width={100} height={100} data={exampleRadarData}>
          <Show when={showRadar()}>
            <Radar dataKey="value" />
          </Show>
          <Comp />
        </RadarChart>
      ));
      flush();

      const expectedPolarItemsSettings: RadarSettings = {
        // `id` is a documented Solid deviation: recharts matches reference
        // elements by object identity, but the port mints a stable id for
        // proxy-safe removal. recharts' expected `radar-` substring still matches.
        id: expect.stringMatching("radar-"),
        type: "radar",
        angleAxisId: 0,
        data: undefined,
        dataKey: "value",
        hide: false,
        radiusAxisId: 0,
      };
      expect(polarItemsSpy).toHaveBeenLastCalledWith([expectedPolarItemsSettings]);

      setShowRadar(false);
      flush();

      expect(polarItemsSpy).toHaveBeenLastCalledWith([]);
    });
  });
});
