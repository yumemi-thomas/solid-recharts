// Ported from recharts 3.11.3 test/chart/AccessibilityLayer.spec.tsx.
// Harness changes: `act` becomes "call, then flush()", `rerender` becomes a signal, and the custom
// legend is a function instead of an element.
import { createSignal, flush, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, test, vi } from "vitest";
import {
  Area,
  AreaChart,
  CartesianGrid,
  DefaultTooltipContent,
  Funnel,
  FunnelChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  Radar,
  RadarChart,
  Tooltip,
  XAxis,
  YAxis,
} from "../../src";
import { PageData } from "../_data";
import {
  expectTooltipNotVisible,
  expectTooltipPayload,
  getTooltip,
} from "../component/Tooltip/tooltipTestHelpers";
import { assertNotNull } from "../helper/assertNotNull";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { fireEvent, render } from "@solidjs/testing-library";

function assertChartA11yAttributes(svg: Element): void {
  expect(svg).not.toBeNull();
  expect(svg).not.toBeUndefined();
  expect(svg).toHaveAttribute("role", "application");
  expect(svg).toHaveAttribute("tabindex", "0");
}

function assertNoA11yAttributes(svg: Element): void {
  expect(svg).not.toBeNull();
  expect(svg).not.toBeUndefined();
  expect(svg).not.toHaveAttribute("role");
  expect(svg).not.toHaveAttribute("tabindex");
}

function getMainSurface(container: HTMLElement | SVGElement): HTMLElement | SVGElement {
  const mainSurface = container.querySelector(
    "svg.recharts-surface:not(.recharts-default-legend svg.recharts-surface)",
  );
  assertNotNull(mainSurface);
  if (!(mainSurface instanceof HTMLElement || mainSurface instanceof SVGElement)) {
    throw new Error("Main surface is not an HTMLElement or SVGElement");
  }
  return mainSurface;
}

const act = (fn: () => void): void => {
  fn();
  flush();
};

function focusChart(container: HTMLElement): void {
  act(() => getMainSurface(container).focus());
}

function blurChart(container: HTMLElement): void {
  act(() => getMainSurface(container).blur());
}

function arrowRight(container: HTMLElement): void {
  act(() => fireEvent.keyDown(getMainSurface(container), { key: "ArrowRight" }));
}

function arrowLeft(container: HTMLElement): void {
  act(() => fireEvent.keyDown(getMainSurface(container), { key: "ArrowLeft" }));
}

function assertNoKeyboardInteractions(container: HTMLElement): void {
  assertNoA11yAttributes(getMainSurface(container));
  expectTooltipNotVisible(container);
  focusChart(container);
  expectTooltipNotVisible(container);
  arrowRight(container);
  expectTooltipNotVisible(container);
  arrowLeft(container);
  expectTooltipNotVisible(container);
}

const radarKeyboardData = [
  { name: "North", uv: 400 },
  { name: "East", uv: 300 },
  { name: "South", uv: 200 },
  { name: "West", uv: 100 },
];

describe.each([true, undefined])(
  "AccessibilityLayer with accessibilityLayer=%s",
  (accessibilityLayer) => {
    describe("AreaChart horizontal", () => {
      test("Add tabindex and role to the svg element", () => {
        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
          </AreaChart>
        ));

        const svg = container.querySelector("svg");
        assertNotNull(svg);
        assertChartA11yAttributes(svg);
      });

      test("When chart receives focus, show the tooltip for the first point", () => {
        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
            <XAxis dataKey="name" />
            <YAxis />
          </AreaChart>
        ));

        expectTooltipNotVisible(container);
        focusChart(container);
        expectTooltipPayload(container, "Page A", ["uv : 400"]);
      });

      test("accessibilityLayer works, even without *Axis elements", () => {
        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
          </AreaChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("uv : 400");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("uv : 300");
      });

      test("Chart updates when it receives left/right arrow keystrokes", () => {
        const mockMouseMovements = vi.fn();

        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
            onMouseMove={mockMouseMovements}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
            <XAxis dataKey="name" />
            <YAxis />
          </AreaChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("Page A");

        const cursor = container.querySelector(".recharts-tooltip-cursor");
        assertNotNull(cursor);

        arrowLeft(container);
        const cursorPathA = cursor.getAttribute("d");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page B");
        const cursorPathB = cursor.getAttribute("d");
        expect(cursorPathA).not.toEqual(cursorPathB);

        arrowRight(container);
        arrowRight(container);
        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page E");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page F");

        arrowLeft(container);
        expect(tooltip).toHaveTextContent("Page E");

        fireEvent.keyDown(getMainSurface(container), { key: "a" });
        flush();
        expect(tooltip).toHaveTextContent("Page E");
        expect(mockMouseMovements).toHaveBeenCalledTimes(0);
      });

      test("Tooltip closes when chart loses focus", () => {
        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
            <XAxis dataKey="name" />
            <YAxis />
          </AreaChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("Page A");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page B");

        blurChart(container);
        expect(tooltip.textContent).toBe("");
      });

      test("Left/right arrow pays attention to if the XAxis is reversed", () => {
        const mockMouseMovements = vi.fn();

        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
            onMouseMove={mockMouseMovements}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
            <XAxis dataKey="name" reversed />
            <YAxis />
          </AreaChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("Page A");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page A");

        arrowLeft(container);
        expect(tooltip).toHaveTextContent("Page B");

        arrowLeft(container);
        arrowLeft(container);
        arrowLeft(container);
        expect(tooltip).toHaveTextContent("Page E");

        arrowLeft(container);
        expect(tooltip).toHaveTextContent("Page F");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page E");

        fireEvent.keyDown(getMainSurface(container), { key: "a" });
        flush();
        expect(tooltip).toHaveTextContent("Page E");
        expect(mockMouseMovements).toHaveBeenCalledTimes(0);
      });

      describe("changing data prop in the middle of keyboard interaction", () => {
        const Expand = (props: { children: JSX.Element }): JSX.Element => {
          const [width, setWidth] = createSignal(6);
          const myData = () => PageData.slice(0, width());

          return (
            <div>
              <pre>{myData().length}</pre>

              <button id="my3" type="button" onClick={() => setWidth(3)}>
                Show 3
              </button>
              <button id="my5" type="button" onClick={() => setWidth(5)}>
                Show 5
              </button>

              <AreaChart
                width={100}
                height={50}
                data={myData()}
                accessibilityLayer={accessibilityLayer}
              >
                <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
                <Tooltip />
                <Legend />
                <XAxis dataKey="name" />
                <YAxis />
                {props.children}
              </AreaChart>
            </div>
          );
        };

        const clickOn = (container: HTMLElement, selector: string): void => {
          const element = container.querySelector(selector);
          assertNotNull(element);
          act(() => fireEvent.click(element));
        };

        const renderTestCase = createSelectorTestCase(Expand);

        test("should start with tooltip not visible", () => {
          const { container } = renderTestCase();
          expectTooltipNotVisible(container);
        });

        test("When chart updates and some data get removed, keyboard interaction state should update too", () => {
          const { container } = renderTestCase();

          const pre = container.querySelector("pre");
          assertNotNull(pre);
          expect(pre.textContent).toBe("6");

          focusChart(container);
          expectTooltipPayload(container, "Page A", ["uv : 400"]);

          arrowRight(container);
          expectTooltipPayload(container, "Page B", ["uv : 300"]);

          arrowRight(container);
          arrowRight(container);
          arrowRight(container);
          arrowRight(container);
          expectTooltipPayload(container, "Page F", ["uv : 189"]);

          clickOn(container, "#my3");
          expect(pre.textContent).toBe("3");

          // The chart only goes from A - C now, so the AccessibilityManager should think "C" is active.
          expectTooltipPayload(container, "Page C", ["uv : 300"]);

          arrowLeft(container);
          // after next arrow, it should follow the new data length, and not iterate through all the previous items that are now gone
          expectTooltipPayload(container, "Page B", ["uv : 300"]);

          clickOn(container, "#my5");
          expect(pre.textContent).toBe("5");

          // The chart now goes from A - E. Since the focus was already on B, B can remain active.
          expectTooltipPayload(container, "Page B", ["uv : 300"]);

          arrowRight(container);
          expectTooltipPayload(container, "Page C", ["uv : 300"]);

          arrowRight(container);
          expectTooltipPayload(container, "Page D", ["uv : 200"]);

          arrowRight(container);
          expectTooltipPayload(container, "Page E", ["uv : 278"]);

          // The chart only goes from A - E, so we shouldn't be able to go right any further.
          arrowRight(container);
          expectTooltipPayload(container, "Page E", ["uv : 278"]);
        });
      });

      test("When the parent of the chart updates, arrow keys still work", () => {
        const [count, setCount] = createSignal(0);
        const { container } = render(() => (
          <div>
            <h1>This is: {count()}</h1>
            <AreaChart
              width={100}
              height={50}
              data={PageData}
              accessibilityLayer={accessibilityLayer}
            >
              <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
              <Tooltip />
              <Legend />
              <XAxis dataKey="name" />
              <YAxis />
            </AreaChart>
          </div>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("Page A");

        act(() => setCount(1));
        // Ignore left arrow when you're already at the left
        arrowLeft(container);
        expect(tooltip).toHaveTextContent("Page A");
      });

      describe("arrow keys snap back into visible domain after zoom (numeric XAxis)", () => {
        const numericData = [
          { name: 1, uv: 10 },
          { name: 2, uv: 20 },
          { name: 3, uv: 30 },
          { name: 4, uv: 40 },
          { name: 5, uv: 50 },
          { name: 6, uv: 60 },
          { name: 7, uv: 70 },
          { name: 8, uv: 80 },
        ];
        const isVisibleValue = (container: HTMLElement): boolean => {
          const tooltipText = getTooltip(container).textContent ?? "";
          return ["30", "40", "50", "60"].some((v) => tooltipText.includes(v));
        };

        const renderZoomableChart = () => {
          const [domain, setDomain] = createSignal<[number, number]>([1, 8]);
          const { container } = render(() => (
            <LineChart
              width={500}
              height={300}
              data={numericData}
              accessibilityLayer={accessibilityLayer}
            >
              <Line dataKey="uv" />
              <Tooltip />
              <XAxis dataKey="name" type="number" domain={domain()} allowDataOverflow />
              <YAxis />
            </LineChart>
          ));
          focusChart(container);
          for (let i = 0; i < 6; i++) {
            arrowRight(container);
          }
          expect(getTooltip(container)).toHaveTextContent("70"); // uv of name=7
          act(() => setDomain([3, 6]));
          return container;
        };

        test("ArrowLeft snaps from an outside-domain index to the last visible tick", () => {
          const container = renderZoomableChart();
          arrowLeft(container);
          expect(isVisibleValue(container)).toBe(true);
        });

        test("ArrowRight snaps from an outside-domain index to the first visible tick", () => {
          const container = renderZoomableChart();
          arrowRight(container);
          expect(isVisibleValue(container)).toBe(true);
        });

        test("After snapping into domain, subsequent arrow presses navigate normally", () => {
          const container = renderZoomableChart();
          arrowLeft(container);
          expect(isVisibleValue(container)).toBe(true);
          arrowLeft(container);
          expect(isVisibleValue(container)).toBe(true);
          arrowRight(container);
          expect(isVisibleValue(container)).toBe(true);
        });
      });

      test("When a tooltip is removed, the AccessibilityLayer does not throw", () => {
        const [toggle, setToggle] = createSignal(true);
        const { container } = render(() => (
          <AreaChart
            width={500}
            height={400}
            data={PageData}
            // Original bug only appeared when the margin property was used. Do not remove this property.
            margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
            accessibilityLayer={accessibilityLayer}
          >
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" />
            <YAxis />
            <Show when={toggle()}>
              <Tooltip />
            </Show>
            <Area type="monotone" dataKey="uv" stackId="1" stroke="#8884d8" fill="#8884d8" />
            <Area type="monotone" dataKey="pv" stackId="1" stroke="#82ca9d" fill="#82ca9d" />
            <Area type="monotone" dataKey="amt" stackId="1" stroke="#ffc658" fill="#ffc658" />
          </AreaChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("Page A");

        // Make sure we move around, to get the AccessibilityManager's active index above 0
        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page B");

        act(() => setToggle(false));
        expect(container.querySelector(".recharts-tooltip-wrapper")).toBeNull();

        expect(() => {
          focusChart(container);
          arrowRight(container);
        }).not.toThrowError();
      });

      test("AccessibilityLayer respects dynamic changes to the XAxis orientation", () => {
        const [reversed, setReversed] = createSignal(false);
        const { container } = render(() => (
          <AreaChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
            <XAxis dataKey="name" reversed={reversed()} />
            <YAxis orientation={reversed() ? "right" : "left"} />
          </AreaChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip.textContent).toBe("");

        focusChart(container);
        expect(tooltip).toHaveTextContent("Page A");

        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page B");

        act(() => setReversed(true));

        // Key events should now go in reverse
        arrowRight(container);
        expect(tooltip).toHaveTextContent("Page A");
      });
    });

    describe("PieChart", () => {
      test("Add tabindex and role to the svg element", () => {
        const { container } = render(() => (
          <PieChart width={100} height={50} accessibilityLayer={accessibilityLayer}>
            <Pie data={PageData} dataKey="uv" />
          </PieChart>
        ));

        const svg = getMainSurface(container);
        assertChartA11yAttributes(svg);
      });

      test("When chart receives focus, show the tooltip for the first sector", () => {
        const { container } = render(() => (
          <PieChart width={500} height={500} accessibilityLayer={accessibilityLayer}>
            <Pie isAnimationActive={false} data={PageData} dataKey="uv" />
            <Tooltip />
          </PieChart>
        ));

        expectTooltipNotVisible(container);
        focusChart(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);
      });

      test("Arrow keys navigate between sectors", () => {
        const { container } = render(() => (
          <PieChart width={500} height={500} accessibilityLayer={accessibilityLayer}>
            <Pie isAnimationActive={false} data={PageData} dataKey="uv" />
            <Tooltip />
          </PieChart>
        ));

        focusChart(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page B : 300"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page C : 300"]);

        arrowLeft(container);
        expectTooltipPayload(container, "", ["Page B : 300"]);

        arrowLeft(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);
      });

      test("Arrow keys stop at boundaries", () => {
        const { container } = render(() => (
          <PieChart width={500} height={500} accessibilityLayer={accessibilityLayer}>
            <Pie isAnimationActive={false} data={PageData} dataKey="uv" />
            <Tooltip />
          </PieChart>
        ));

        focusChart(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);

        arrowLeft(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);

        for (let i = 0; i < PageData.length - 1; i++) {
          arrowRight(container);
        }
        expectTooltipPayload(container, "", ["Page F : 189"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page F : 189"]);
      });

      test("Tooltip closes when PieChart loses focus", () => {
        const { container } = render(() => (
          <PieChart width={500} height={500} accessibilityLayer={accessibilityLayer}>
            <Pie isAnimationActive={false} data={PageData} dataKey="uv" />
            <Tooltip />
          </PieChart>
        ));

        expectTooltipNotVisible(container);

        focusChart(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page B : 300"]);

        blurChart(container);
        expect(getTooltip(container).textContent).toBe("");
      });
    });

    describe("RadarChart", () => {
      test("When chart receives focus, arrow keys navigate its tooltip around the polar axis", () => {
        const coordinateSpy = vi.fn();
        const { container } = render(() => (
          <RadarChart
            width={400}
            height={400}
            cx={200}
            cy={200}
            outerRadius={100}
            data={radarKeyboardData}
            accessibilityLayer={accessibilityLayer}
          >
            <PolarAngleAxis dataKey="name" />
            <Radar isAnimationActive={false} dataKey="uv" />
            <Tooltip
              content={(props) => {
                coordinateSpy(props.coordinate);
                return <DefaultTooltipContent {...props} />;
              }}
            />
          </RadarChart>
        ));

        focusChart(container);
        expectTooltipPayload(container, "North", ["uv : 400"]);
        const cursor = container.querySelector(".recharts-tooltip-cursor");
        assertNotNull(cursor);
        expect(cursor).toHaveAttribute("d", "M200,200L200,100");
        expect(coordinateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ x: 200, y: 100 }));

        arrowRight(container);
        expectTooltipPayload(container, "East", ["uv : 300"]);
        expect(cursor).toHaveAttribute("d", "M200,200L300,200");
        expect(coordinateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ x: 300, y: 200 }));

        arrowLeft(container);
        expectTooltipPayload(container, "North", ["uv : 400"]);
        expect(cursor).toHaveAttribute("d", "M200,200L200,100");

        blurChart(container);
        expectTooltipNotVisible(container);
        expect(container.querySelector(".recharts-tooltip-cursor")).not.toBeInTheDocument();
      });
    });

    describe("FunnelChart", () => {
      test("Add tabindex and role to the svg element", () => {
        const { container } = render(() => (
          <FunnelChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Funnel dataKey="uv" stroke="#ff7300" fill="#ff7300" />
          </FunnelChart>
        ));

        const svg = getMainSurface(container);
        assertChartA11yAttributes(svg);
      });

      test("When chart receives focus, show the tooltip for the first segment", () => {
        const { container } = render(() => (
          <FunnelChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
          >
            <Funnel dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
          </FunnelChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip).toHaveTextContent("");

        focusChart(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);
      });

      test("Chart updates when it receives left/right arrow keystrokes", () => {
        const mockMouseMovements = vi.fn();

        const { container } = render(() => (
          <FunnelChart
            width={100}
            height={50}
            data={PageData}
            accessibilityLayer={accessibilityLayer}
            onMouseMove={mockMouseMovements}
          >
            <Funnel dataKey="uv" stroke="#ff7300" fill="#ff7300" />
            <Tooltip />
            <Legend />
          </FunnelChart>
        ));

        const tooltip = getTooltip(container);
        expect(tooltip).toHaveTextContent("");
        expect(mockMouseMovements.mock.instances).toHaveLength(0);

        focusChart(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);
        expect(mockMouseMovements.mock.instances).toHaveLength(0);

        arrowLeft(container);
        expectTooltipPayload(container, "", ["Page A : 400"]);
        expect(mockMouseMovements.mock.instances).toHaveLength(0);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page B : 300"]);
        expect(mockMouseMovements.mock.instances).toHaveLength(0);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page C : 300"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page D : 200"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page E : 278"]);

        arrowRight(container);
        expectTooltipPayload(container, "", ["Page F : 189"]);
        expect(mockMouseMovements.mock.instances).toHaveLength(0);

        arrowLeft(container);
        expectTooltipPayload(container, "", ["Page E : 278"]);
        expect(mockMouseMovements.mock.instances).toHaveLength(0);

        fireEvent.keyDown(getMainSurface(container), { key: "a" });
        flush();
        expectTooltipPayload(container, "", ["Page E : 278"]);
        expect(mockMouseMovements.mock.instances).toHaveLength(0);
      });
    });
  },
);

describe("AccessibilityLayer with accessibilityLayer=false", () => {
  const accessibilityLayer = false;

  describe("AreaChart", () => {
    test("does not add tabindex and role to the svg element", () => {
      const { container } = render(() => (
        <AreaChart width={100} height={50} data={PageData} accessibilityLayer={accessibilityLayer}>
          <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
        </AreaChart>
      ));

      const svg = getMainSurface(container);
      assertNoA11yAttributes(svg);
    });

    test("does not show tooltip using keyboard", () => {
      const { container } = render(() => (
        <AreaChart width={100} height={50} data={PageData} accessibilityLayer={accessibilityLayer}>
          <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
          <Tooltip />
          <Legend />
          <XAxis dataKey="name" />
          <YAxis />
        </AreaChart>
      ));

      assertNoKeyboardInteractions(container);
    });
  });

  describe("FunnelChart", () => {
    test("does not add tabindex and role to the svg element", () => {
      const { container } = render(() => (
        <FunnelChart
          width={100}
          height={50}
          data={PageData}
          accessibilityLayer={accessibilityLayer}
        >
          <Funnel dataKey="uv" stroke="#ff7300" fill="#ff7300" />
        </FunnelChart>
      ));

      const svg = getMainSurface(container);
      assertNoA11yAttributes(svg);
    });

    test("does not show tooltip using keyboard", () => {
      const { container } = render(() => (
        <FunnelChart
          width={100}
          height={50}
          data={PageData}
          accessibilityLayer={accessibilityLayer}
        >
          <Funnel dataKey="uv" stroke="#ff7300" fill="#ff7300" />
          <Tooltip />
          <Legend />
        </FunnelChart>
      ));

      assertNoKeyboardInteractions(container);
    });
  });

  describe("PieChart", () => {
    test("does not tabindex and role to the svg element", () => {
      const { container } = render(() => (
        <PieChart width={100} height={50} accessibilityLayer={accessibilityLayer}>
          <Pie data={PageData} dataKey="uv" />
        </PieChart>
      ));

      const svg = getMainSurface(container);
      assertNoA11yAttributes(svg);
    });

    test("does not show tooltip using keyboard", () => {
      const { container } = render(() => (
        <PieChart width={100} height={50} accessibilityLayer={accessibilityLayer}>
          <Pie dataKey="uv" data={PageData} />
          <Tooltip />
        </PieChart>
      ));

      assertNoKeyboardInteractions(container);
    });
  });
});

describe("Keyboard preventDefault while the accessibility layer consumes the key", () => {
  function renderArea(accessibilityLayer?: boolean) {
    return render(() => (
      <AreaChart width={100} height={50} data={PageData} accessibilityLayer={accessibilityLayer}>
        <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
        <Tooltip />
        <XAxis dataKey="name" />
        <YAxis />
      </AreaChart>
    ));
  }

  // fireEvent returns false only when a handler called preventDefault, so invert it to read "was the default consumed".
  function defaultConsumed(container: HTMLElement, key: string): boolean {
    focusChart(container);
    return !fireEvent.keyDown(getMainSurface(container), { key });
  }

  test.each(["ArrowLeft", "ArrowRight", "Enter"])(
    "should consume the browser default for %s so the page does not scroll",
    (key) => {
      const { container } = renderArea();
      expect(defaultConsumed(container, key)).toBe(true);
    },
  );

  test("should leave the browser default of other keys untouched", () => {
    const { container } = renderArea();
    expect(defaultConsumed(container, "a")).toBe(false);
    expect(defaultConsumed(container, "Tab")).toBe(false);
  });

  test.each([
    ["ArrowLeft", "altKey"],
    ["ArrowRight", "altKey"],
    ["ArrowLeft", "ctrlKey"],
    ["ArrowRight", "metaKey"],
    ["Enter", "metaKey"],
  ])("should leave the browser shortcut %s with %s to the browser", (key, modifier) => {
    // Alt+ArrowLeft is "back", Cmd+ArrowLeft is "back" on macOS, and so on.
    const { container } = renderArea();
    focusChart(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);
    expect(fireEvent.keyDown(getMainSurface(container), { key, [modifier]: true })).toBe(true);
    flush();
    // The tooltip stays where it was, too.
    expectTooltipPayload(container, "Page A", ["uv : 400"]);
  });

  test("should still move the tooltip on an arrow key with Shift", () => {
    const { container } = renderArea();
    focusChart(container);
    expect(
      fireEvent.keyDown(getMainSurface(container), { key: "ArrowRight", shiftKey: true }),
    ).toBe(false);
    flush();
    expectTooltipPayload(container, "Page B", ["uv : 300"]);
  });

  test("should not consume anything when the accessibility layer is off", () => {
    const { container } = renderArea(false);
    expect(defaultConsumed(container, "ArrowRight")).toBe(false);
    expect(defaultConsumed(container, "Enter")).toBe(false);
  });

  test("should not consume the browser default of a button rendered inside the chart", () => {
    // The wrapper hosts custom children too, so a key event that bubbles up from a button in a
    // custom legend must keep its default, otherwise the button can no longer be activated.
    const { container } = render(() => (
      <AreaChart width={100} height={50} data={PageData}>
        <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
        <Tooltip />
        <XAxis dataKey="name" />
        <YAxis />
        <Legend content={() => <button type="button">Legend action</button>} />
      </AreaChart>
    ));
    const button = container.querySelector("button");
    assertNotNull(button);
    expect(fireEvent.keyDown(button, { key: "Enter" })).toBe(true);
    expect(fireEvent.keyDown(button, { key: "ArrowRight" })).toBe(true);
  });
});

describe("AreaChart horizontal", () => {
  const renderTestCase = createSelectorTestCase((props) => (
    <AreaChart width={100} height={50} data={PageData}>
      <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
      <Tooltip />
      <Legend />
      <XAxis dataKey="name" />
      <YAxis />
      {props.children}
    </AreaChart>
  ));

  test("When chart receives focus, show the tooltip for the first point", () => {
    const { container } = renderTestCase();

    expectTooltipNotVisible(container);
    focusChart(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);
  });

  test("when arrow right is pressed, tooltip moves to second data point", () => {
    const { container } = renderTestCase();

    expectTooltipNotVisible(container);
    focusChart(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page B", ["uv : 300"]);
  });

  test("should stay on the first index after pressing left", () => {
    const { container } = renderTestCase();

    expectTooltipNotVisible(container);
    focusChart(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);

    arrowLeft(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);
  });

  test("after it arrives at the end of the available data and then press arrow right again, it will continue showing the last item", () => {
    const { container } = renderTestCase();

    expectTooltipNotVisible(container);
    focusChart(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page B", ["uv : 300"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page C", ["uv : 300"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page D", ["uv : 200"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page E", ["uv : 278"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page F", ["uv : 189"]);

    arrowRight(container);
    expectTooltipPayload(container, "Page F", ["uv : 189"]);
  });
});

describe("AreaChart vertical", () => {
  const renderTestCase = createSelectorTestCase((props) => (
    <AreaChart width={100} height={50} data={PageData} layout="vertical">
      <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
      <Tooltip />
      <Legend />
      <XAxis type="number" />
      <YAxis dataKey="name" type="category" />
      {props.children}
    </AreaChart>
  ));

  test("When chart receives focus, show the tooltip for the first point", () => {
    const { container } = renderTestCase();

    expectTooltipNotVisible(container);
    focusChart(container);
    expectTooltipPayload(container, "Page A", ["uv : 400"]);
  });
});

describe("Multiple charts navigation", () => {
  test("Tooltip closes when tabbing away from one chart to another", () => {
    const { container } = render(() => (
      <div>
        <AreaChart width={100} height={50} data={PageData}>
          <Area type="monotone" dataKey="uv" stroke="#ff7300" fill="#ff7300" />
          <Tooltip />
          <XAxis dataKey="name" />
          <YAxis />
        </AreaChart>
        <AreaChart width={100} height={50} data={PageData}>
          <Area type="monotone" dataKey="pv" stroke="#387908" fill="#387908" />
          <Tooltip />
          <XAxis dataKey="name" />
          <YAxis />
        </AreaChart>
      </div>
    ));

    const tooltips = container.querySelectorAll(".recharts-tooltip-wrapper");
    expect(tooltips).toHaveLength(2);
    const [tooltip1, tooltip2] = Array.from(tooltips);
    assertNotNull(tooltip1);
    assertNotNull(tooltip2);

    const svgs = container.querySelectorAll<SVGElement>("svg.recharts-surface");
    expect(svgs).toHaveLength(2);
    const [svg1, svg2] = Array.from(svgs);
    assertNotNull(svg1);
    assertNotNull(svg2);

    // Initially, both tooltips should be hidden
    expect(tooltip1.textContent).toBe("");
    expect(tooltip2.textContent).toBe("");

    // Focus first chart
    act(() => svg1.focus());
    expect(tooltip1).toHaveTextContent("Page A");
    expect(tooltip2.textContent).toBe("");

    // Navigate in first chart
    act(() => fireEvent.keyDown(svg1, { key: "ArrowRight" }));
    expect(tooltip1).toHaveTextContent("Page B");
    expect(tooltip2.textContent).toBe("");

    // Blur first chart and focus second chart (simulating Tab key)
    act(() => {
      svg1.blur();
      svg2.focus();
    });

    // First tooltip should be hidden, second tooltip should show
    expect(tooltip1.textContent).toBe("");
    expect(tooltip2).toHaveTextContent("Page A");
  });
});
