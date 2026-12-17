// Ported from recharts 3.11.3 test/cartesian/Brush.spec.tsx.
// user-event -> fireEvent. The element form of `traveller` becomes a function that spreads the props it gets.
import { describe, expect, it, test, vi } from "vitest";
import { createEffect, createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render, fireEvent, screen, waitFor } from "@solidjs/testing-library";
import {
  Bar,
  BarChart,
  Brush,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  YAxis,
} from "../../src";
import type { BrushProps } from "../../src";
import { assertNotNull } from "../helper/assertNotNull";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { expectYAxisTicks } from "../helper/expectAxisTicks";
import { expectLastCalledWith } from "../helper/expectLastCalledWith";
import { useAppSelector } from "../../src/state/hooks";
import {
  selectAxisRangeWithReverse,
  selectDisplayedData,
} from "../../src/state/selectors/axisSelectors";
import { useIsPanorama } from "../../src/context/PanoramaContext";
import { useViewBox } from "../../src/context/chartLayoutContext";
import { PageData as pageData } from "../_data";
import { selectChartDataWithIndexes } from "../../src/state/selectors/dataSelectors";

// `pageX` isn't a MouseEventInit field (and testing-library doesn't assign it), so
// define it explicitly on a bubbling event — the Brush reads e.pageX (like recharts).
function mouseEventWithPageX(type: string, pageX: number): MouseEvent {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "pageX", { value: pageX, configurable: true });
  return ev;
}

type ExpectedBrush = {
  x: string;
  y: string;
  width: string;
  height: string;
};

function expectBrush(container: Element, expected: ExpectedBrush): void {
  assertNotNull(container);
  const brush = container.querySelector(".recharts-brush rect");
  assertNotNull(brush);
  const actual = {
    x: brush.getAttribute("x"),
    y: brush.getAttribute("y"),
    width: brush.getAttribute("width"),
    height: brush.getAttribute("height"),
  };
  expect(actual).toEqual(expected);
}

describe("<Brush />", () => {
  const data = [
    { date: "2023-01-01", value: 10, name: "A" },
    { date: "2023-01-02", value: 20, name: "B" },
    { date: "2023-01-03", value: 10, name: "C" },
    { date: "2023-01-04", value: 30, name: "D" },
    { date: "2023-01-05", value: 50, name: "E" },
    { date: "2023-01-06", value: 10, name: "F" },
    { date: "2023-01-07", value: 30, name: "G" },
    { date: "2023-01-08", value: 20, name: "H" },
    { date: "2023-01-09", value: 10, name: "I" },
    { date: "2023-01-10", value: 70, name: "J" },
    { date: "2023-01-11", value: 40, name: "K" },
    { date: "2023-01-12", value: 20, name: "L" },
    { date: "2023-01-13", value: 10, name: "M" },
    { date: "2023-01-14", value: 10, name: "N" },
  ];

  test("Render 2 travelers and 1 slide in simple Brush", () => {
    const { container } = render(() => (
      <BarChart width={400} height={100} data={data}>
        <Brush dataKey="value" x={100} y={50} width={400} height={40} />
      </BarChart>
    ));

    expectBrush(container, {
      height: "40",
      width: "400",
      x: "100",
      y: "50",
    });

    const allTravellers = container.querySelectorAll(".recharts-brush-traveller");
    expect(allTravellers).toHaveLength(2);
    expect(container.querySelectorAll(".recharts-brush-slide")).toHaveLength(1);

    const [traveller1, traveller2] = allTravellers;
    assertNotNull(traveller1);
    assertNotNull(traveller2);
    expect(traveller1.getAttributeNames()).toEqual([
      "class",
      "tabindex",
      "role",
      "aria-label",
      "aria-valuenow",
      "style",
    ]);
    expect(traveller1.getAttribute("class")).toBe("recharts-layer recharts-brush-traveller");
    expect(traveller1.getAttribute("tabindex")).toBe("0");
    expect(traveller1.getAttribute("role")).toBe("slider");
    // sic! the label says "value" but it actually renders `name` property, not the dataKey, why?
    expect(traveller1.getAttribute("aria-label")).toBe("Min value: A, Max value: N");
    // this is using X in pixels, not value, why? Doesn't sound very accessible
    expect(traveller1.getAttribute("aria-valuenow")).toBe("100");
    expect(traveller1.getAttribute("style")).toBe("cursor: col-resize;");
    expect(traveller1.innerHTML).toMatchSnapshot();

    expect(traveller2.getAttributeNames()).toEqual([
      "class",
      "tabindex",
      "role",
      "aria-label",
      "aria-valuenow",
      "style",
    ]);
    expect(traveller2.getAttribute("class")).toBe("recharts-layer recharts-brush-traveller");
    expect(traveller2.getAttribute("tabindex")).toBe("0");
    expect(traveller2.getAttribute("role")).toBe("slider");
    // sic! the label says "value" but it actually renders `name` property, not the dataKey, why?
    expect(traveller2.getAttribute("aria-label")).toBe("Min value: A, Max value: N");
    // this is using X in pixels, not value, why? Doesn't sound very accessible
    expect(traveller2.getAttribute("aria-valuenow")).toBe("495");
    expect(traveller2.getAttribute("style")).toBe("cursor: col-resize;");
    expect(traveller2.innerHTML).toMatchSnapshot();
  });

  test("custom traveller should receive extra props", () => {
    const { container } = render(() => (
      <BarChart width={400} height={100} data={data}>
        <Brush
          dataKey="value"
          x={100}
          y={50}
          width={400}
          height={40}
          traveller={(travellerProps) => (
            <rect data-testid="custom-traveller-element" {...travellerProps} />
          )}
        />
      </BarChart>
    ));

    expectBrush(container, {
      height: "40",
      width: "400",
      x: "100",
      y: "50",
    });

    const customTraveller = container.querySelector('[data-testid="custom-traveller-element"]');
    assertNotNull(customTraveller);
    expect(customTraveller).toBeInTheDocument();
    expect(customTraveller).toBeVisible();
    expect(customTraveller.getAttributeNames().sort()).toEqual(
      ["data-testid", "x", "y", "width", "height", "fill", "stroke"].sort(),
    );
    expect(customTraveller.getAttribute("data-testid")).toBe("custom-traveller-element");
    expect(customTraveller.getAttribute("x")).toBe("100");
    expect(customTraveller.getAttribute("y")).toBe("50");
    expect(customTraveller.getAttribute("width")).toBe("5");
    expect(customTraveller.getAttribute("height")).toBe("40");
    expect(customTraveller.getAttribute("fill")).toBe("#fff");
    expect(customTraveller.getAttribute("stroke")).toBe("#666");
  });

  test("custom traveller component receives props", () => {
    const spy = vi.fn();
    const CustomTraveller = (props: unknown): JSX.Element => {
      spy(props);
      return <div data-testid="custom-traveller-element" />;
    };
    const { container } = render(() => (
      <BarChart width={400} height={100} data={data}>
        <Brush
          dataKey="value"
          x={100}
          y={50}
          width={400}
          height={40}
          fill="#abc"
          stroke="#def"
          traveller={CustomTraveller}
        />
      </BarChart>
    ));
    const customTraveller = container.querySelector('[data-testid="custom-traveller-element"]');
    expect(customTraveller).toBeInTheDocument();
    expect(customTraveller).toBeVisible();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenNthCalledWith(1, {
      x: 100,
      y: 50,
      width: 5,
      height: 40,
      fill: "#abc",
      stroke: "#def",
    });
    expect(spy).toHaveBeenNthCalledWith(2, {
      x: 495,
      y: 50,
      width: 5,
      height: 40,
      fill: "#abc",
      stroke: "#def",
    });
  });

  describe("with panorama", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <LineChart width={400} height={100} data={data}>
        <Line dataKey="value" dot isAnimationActive={false} />
        <Brush dataKey="value" x={100} y={50} width={400} height={40}>
          <LineChart>
            <Line dataKey="value" dot isAnimationActive={false} />
          </LineChart>
        </Brush>
        {props.children}
      </LineChart>
    ));

    function selectAllDotsInMainChart(container: Element): NodeListOf<Element> {
      return container.querySelectorAll(".recharts-line-dot:not(.recharts-brush *)");
    }

    function selectAllDotsInPanorama(container: Element): NodeListOf<Element> {
      return container.querySelectorAll(".recharts-brush .recharts-line-dot");
    }

    it("should render two lines, one for the big chart another in the panorama", () => {
      const { container } = renderTestCase();

      const dotsInPanorama = selectAllDotsInPanorama(container);
      expect(dotsInPanorama).toHaveLength(data.length);

      const dotsInMainChart = selectAllDotsInMainChart(container);
      expect(dotsInMainChart).toHaveLength(data.length);
    });

    it("should hide dots in the main chart after moving the slider, but keep all dots in the panorama visible", () => {
      const { container, spy } = renderTestCase(selectChartDataWithIndexes);

      expectLastCalledWith(spy, {
        chartData: data,
        dataStartIndex: 0,
        dataEndIndex: data.length - 1,
        computedData: undefined,
      });

      // The vendored test fires mouseMove on the traveller with clientX; the port
      // drags via the Brush's window capture listeners with an explicit pageX
      // (jsdom doesn't derive pageX from clientX), flushing after mouseDown so the
      // "isTravellerMoving" signal is visible before the move.
      const slider = container.querySelector(".recharts-brush-traveller") as SVGGElement;
      fireEvent.mouseDown(slider);
      flush();
      window.dispatchEvent(mouseEventWithPageX("mousemove", 200));
      window.dispatchEvent(mouseEventWithPageX("mouseup", 200));
      flush();

      expectLastCalledWith(spy, {
        chartData: data,
        dataStartIndex: 6,
        dataEndIndex: data.length - 1,
        computedData: undefined,
      });

      const dotsInPanorama = selectAllDotsInPanorama(container);
      expect(dotsInPanorama).toHaveLength(data.length);

      const dotsInMainChart = selectAllDotsInMainChart(container);
      expect(dotsInMainChart).toHaveLength(data.length - 6);
    });
  });

  test("Don't render any travellers or slide when data is empty in simple Brush", () => {
    const { container } = render(() => (
      <BarChart width={400} height={100} data={[]}>
        <Brush x={100} y={50} width={400} height={40} />
      </BarChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-brush-traveller")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-brush-slide")).toHaveLength(0);
  });

  test("Renders Brush in a custom component", () => {
    const CustomBrush = (props: BrushProps): JSX.Element => {
      return <Brush {...props} />;
    };

    const { container } = render(() => (
      <BarChart width={400} height={100} data={[]}>
        <CustomBrush x={100} y={50} width={400} height={40} />
      </BarChart>
    ));
    flush();
    expect(container.querySelectorAll(".recharts-brush-traveller")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-brush-slide")).toHaveLength(0);
  });

  test("mouse down on traveller will trigger the brush text display, and mouse move out will hide the brush text", () => {
    // wrap brush with a bar chart to make brush traveler work
    const { container } = render(() => (
      <BarChart
        width={500}
        height={100}
        data={data}
        margin={{
          right: 100,
          left: 100,
        }}
      >
        <Brush dataKey="date" height={90} stroke="#8884d8" />
      </BarChart>
    ));
    flush();

    expectBrush(container, {
      height: "90",
      width: "300",
      x: "100",
      y: "10",
    });

    const brushSlide = container.querySelector(".recharts-brush-slide");
    assertNotNull(brushSlide);
    fireEvent.mouseDown(brushSlide);
    flush();

    expect(container.querySelectorAll(".recharts-brush-texts")).toHaveLength(1);
    expect(screen.getAllByText(data[0]!.date)).toHaveLength(1);
    expect(screen.getAllByText(data[data.length - 1]!.date)).toHaveLength(1);

    fireEvent.mouseUp(window);
    flush();

    expect(container.querySelectorAll(".recharts-brush-texts")).toHaveLength(0);
  });

  test("render text when alwaysShowText is true", () => {
    const { container } = render(() => (
      <BarChart width={500} height={100} data={data}>
        <Brush x={100} y={50} width={400} height={40} alwaysShowText />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-layer.recharts-brush-texts")).toHaveLength(1);
  });

  test("Should not filter out the value 0 in scaleValues and cause indices to be off by 1", async () => {
    const { container } = render(() => (
      <ComposedChart
        width={200}
        height={100}
        data={data.slice(0, 6)}
        margin={{ left: 0, right: 0, top: 0, bottom: 0 }}
      >
        <Brush>
          <LineChart>
            <Line dataKey="name" dot isAnimationActive={false} />
          </LineChart>
        </Brush>
      </ComposedChart>
    ));
    flush();
    const traveller = container.querySelectorAll(".recharts-brush-traveller")[1] as SVGGElement;
    expect(traveller).toBeDefined();
    fireEvent.focus(traveller);
    flush();

    const text = container.querySelector('.recharts-brush-texts text[text-anchor="start"]');
    assertNotNull(text);
    expect(text.textContent).toBe("5");

    fireEvent.keyDown(traveller, {
      key: "ArrowLeft",
    });
    flush();
    await waitFor(() => {
      expect(text.textContent).toBe("4");
    });
    fireEvent.keyDown(traveller, {
      key: "ArrowRight",
    });
    flush();

    await waitFor(() => {
      // there are 6 data points, left and then right should have index 5
      expect(text.textContent).toBe("5");
    });
  });

  test("Render panorama when specified LineChart as child", () => {
    const { container } = render(() => (
      <BarChart width={400} height={100} data={data}>
        <Brush x={90} y={40} width={300} height={50}>
          <LineChart>
            <Line dataKey="value" />
          </LineChart>
        </Brush>
      </BarChart>
    ));

    expectBrush(container, {
      height: "50",
      width: "300",
      x: "90",
      y: "40",
    });

    expect(container.querySelectorAll(".recharts-line")).toHaveLength(1);
  });

  test("mouse over on traveller will trigger the brush text display", () => {
    // wrap brush with a bar chart to make brush traveler work
    const { container } = render(() => (
      <BarChart width={500} height={100} data={data}>
        <Brush dataKey="date" height={90} stroke="#8884d8" />
      </BarChart>
    ));

    expectBrush(container, {
      height: "90",
      width: "490",
      x: "5",
      y: "5",
    });

    const brushSlide = container.querySelector(".recharts-brush-slide");
    assertNotNull(brushSlide);
    // React makes mouseenter out of mouseover.
    fireEvent.mouseEnter(brushSlide);
    flush();

    expect(container.querySelectorAll(".recharts-brush-texts")).toHaveLength(1);
    expect(screen.getAllByText(data[0]?.date ?? "")).toHaveLength(1);
    expect(screen.getAllByText(data[data.length - 1]?.date ?? "")).toHaveLength(1);
  });

  describe("Brush a11y features", () => {
    test("Brush travellers should be marked up correctly", () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush dataKey="value" x={100} y={50} width={400} height={40} />
        </BarChart>
      ));
      flush();

      const travellers = container.querySelectorAll(".recharts-brush-traveller");
      expect(travellers).toHaveLength(2);
      expect(container.querySelectorAll(".recharts-brush-slide")).toHaveLength(1);
      travellers.forEach((travellerElement) => {
        // tabIndex=0 is necessary for a keyboard user to tab to an element.
        // If this fails, the component ceases to be accessible in any way.
        expect(travellerElement).toHaveProperty("tabIndex", 0);
      });
    });

    test("Brush text should appear while travellers are in focus", async () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush dataKey="value" x={100} y={50} width={400} height={40} />
        </BarChart>
      ));
      flush();

      // By default, no text should appear
      expect(container.querySelector(".recharts-brush-texts")).toBeNull();

      // After focusing on a traveller, the text should appear
      const traveller = container.querySelector(".recharts-brush-traveller") as SVGGElement;
      fireEvent.focus(traveller);
      flush();

      await waitFor(() => {
        expect(container.querySelector(".recharts-brush-texts")).not.toBeNull();
      });

      // After blurring that traveller, the text should disappear again
      fireEvent.blur(traveller);
      flush();

      await waitFor(() => {
        expect(container.querySelector(".recharts-brush-texts")).toBeNull();
      });
    });

    test("Travellers should move when valid keyboard events are fired", async () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush dataKey="value" x={100} y={50} width={400} height={40} />
        </BarChart>
      ));
      flush();

      const traveller = container.querySelector(".recharts-brush-traveller") as SVGGElement;
      fireEvent.focus(traveller);
      flush();

      await waitFor(() => {
        expect(container.querySelector(".recharts-brush-texts")).not.toBeNull();
      });

      // Re-query each time: Solid replaces the <Text> node when its content changes.
      const textContent = (): string | null | undefined =>
        container.querySelector('.recharts-brush-texts text[text-anchor="end"]')?.textContent;
      expect(textContent()).toBe("10");

      fireEvent.keyDown(traveller, {
        key: "ArrowRight",
      });
      flush();
      await waitFor(() => {
        expect(textContent()).toBe("20");
      });

      fireEvent.keyDown(traveller, {
        key: "ArrowLeft",
      });
      flush();
      await waitFor(() => {
        expect(textContent()).toBe("10");
      });
    });

    test("Travellers should move by `gap` data points with the keyboard", () => {
      const onChange = vi.fn();
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush
            dataKey="value"
            x={100}
            y={50}
            width={400}
            height={40}
            gap={2}
            onChange={onChange}
          />
        </BarChart>
      ));

      const [leftTraveller, rightTraveller] = Array.from(
        container.querySelectorAll(".recharts-brush-traveller"),
      );
      assertNotNull(leftTraveller);
      assertNotNull(rightTraveller);

      fireEvent.keyDown(leftTraveller, { key: "ArrowRight" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 2, endIndex: 13 });
      fireEvent.keyDown(leftTraveller, { key: "ArrowRight" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 4, endIndex: 13 });
      fireEvent.keyDown(leftTraveller, { key: "ArrowLeft" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 2, endIndex: 13 });

      // the last index is not on the gap grid, but it stays reachable, as when dragging
      fireEvent.keyDown(rightTraveller, { key: "ArrowLeft" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 2, endIndex: 12 });
      fireEvent.keyDown(rightTraveller, { key: "ArrowLeft" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 2, endIndex: 10 });
      fireEvent.keyDown(rightTraveller, { key: "ArrowRight" });
      flush();
      fireEvent.keyDown(rightTraveller, { key: "ArrowRight" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 2, endIndex: 13 });
    });

    test("Travellers should move by one step with the keyboard after being dragged past each other", () => {
      const onChange = vi.fn();
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush
            dataKey="value"
            x={100}
            y={50}
            width={400}
            height={40}
            startIndex={2}
            endIndex={6}
            onChange={onChange}
          />
        </BarChart>
      ));

      const [leftTraveller, rightTraveller] = Array.from(
        container.querySelectorAll(".recharts-brush-traveller"),
      );
      assertNotNull(leftTraveller);
      assertNotNull(rightTraveller);

      // drag the left traveller past the right one, so the dragged traveller now holds the end index
      fireEvent.mouseDown(leftTraveller);
      flush();
      fireEvent.mouseMove(leftTraveller, { clientX: 250 });
      flush();
      fireEvent.mouseUp(leftTraveller);
      flush();
      expectLastCalledWith(onChange, { startIndex: 6, endIndex: 10 });

      fireEvent.keyDown(leftTraveller, { key: "ArrowLeft" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 6, endIndex: 9 });

      fireEvent.keyDown(leftTraveller, { key: "ArrowRight" });
      flush();
      fireEvent.keyDown(leftTraveller, { key: "ArrowRight" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 6, endIndex: 11 });

      // the other traveller now holds the start index
      fireEvent.keyDown(rightTraveller, { key: "ArrowLeft" });
      flush();
      expectLastCalledWith(onChange, { startIndex: 5, endIndex: 11 });
    });

    test("Travellers should move when valid keyboard events are fired AFTER mouse interaction", async () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush dataKey="value" x={100} y={50} width={400} height={40} />
        </BarChart>
      ));
      flush();

      const traveller = container.querySelector(".recharts-brush-traveller") as SVGGElement;

      fireEvent.mouseDown(traveller);
      fireEvent.mouseMove(traveller, { clientX: 30 });
      fireEvent.mouseUp(traveller);
      flush();

      fireEvent.focus(traveller);
      flush();

      await waitFor(() => {
        expect(container.querySelector(".recharts-brush-texts")).not.toBeNull();
      });

      // Re-query each time: Solid replaces the <Text> node when its content changes.
      const textContent = (): string | null | undefined =>
        container.querySelector('.recharts-brush-texts text[text-anchor="end"]')?.textContent;
      expect(textContent()).toBe("10");

      fireEvent.keyDown(traveller, {
        key: "ArrowRight",
      });
      flush();
      await waitFor(() => {
        expect(textContent()).toBe("20");
      });

      fireEvent.keyDown(traveller, {
        key: "ArrowLeft",
      });
      flush();
      await waitFor(() => {
        expect(textContent()).toBe("10");
      });
    });
  });

  // Ported from the reference "Travellers should move..." controlled block. The
  // React useState + number-input fixture becomes a Solid signal + in-tree button
  // (writing the signal from test scope would re-render with an ownerless effect
  // → NO_OWNER diagnostic; the button keeps the swap inside the render root).
  describe("with controlled startIndex/endIndex", () => {
    const ControlledPanoramicBrush = () => {
      const [startIndex, setStartIndex] = createSignal<number | undefined>(3);
      const [endIndex, setEndIndex] = createSignal<number | undefined>(data.length - 1);

      return (
        <>
          <ComposedChart data={data} height={400} width={400}>
            <Line dataKey="value" isAnimationActive={false} />
            <ReferenceLine y={30} />

            <Brush
              startIndex={startIndex()}
              endIndex={endIndex()}
              onChange={(e) => {
                setEndIndex(e.endIndex);
                setStartIndex(e.startIndex);
              }}
              alwaysShowText
            >
              <ComposedChart>
                <Line dataKey="value" isAnimationActive={false} />
                <ReferenceLine y={30} />
              </ComposedChart>
            </Brush>
          </ComposedChart>
          <input
            type="number"
            aria-label="startIndex"
            value={startIndex()}
            onInput={(evt) => {
              const num = Number(evt.currentTarget.value);
              if (Number.isInteger(num)) setStartIndex(num);
            }}
          />
          <input
            aria-label="endIndex"
            value={endIndex()}
            onInput={(evt) => {
              const num = Number(evt.currentTarget.value);
              if (Number.isInteger(num)) setEndIndex(num);
            }}
          />
        </>
      );
    };

    const type = (input: HTMLInputElement, value: string) => {
      fireEvent.input(input, { target: { value } });
      flush();
    };

    test("Travellers should move and chart should update when brush start and end indexes are controlled", () => {
      const { container } = render(() => <ControlledPanoramicBrush />);
      assertNotNull(container);

      const traveller = container.querySelector(".recharts-brush-traveller");
      assertNotNull(traveller);
      fireEvent.focus(traveller);
      flush();

      const startIndexInput = screen.getByLabelText<HTMLInputElement>("startIndex");
      const endIndexInput = screen.getByLabelText<HTMLInputElement>("endIndex");

      type(startIndexInput, "");
      type(startIndexInput, "2");
      type(endIndexInput, "");
      type(endIndexInput, "5");

      const brushTexts = container.getElementsByClassName("recharts-brush-texts").item(0)?.children;
      assertNotNull(brushTexts);
      expect(brushTexts.item(0)).toBeInTheDocument();

      expect(brushTexts.item(0)?.textContent).toContain("2");
      expect(brushTexts.item(1)?.textContent).toContain("5");
    });

    test("Should render panorama in brush", () => {
      const { container } = render(() => <ControlledPanoramicBrush />);
      flush();

      const svgs = container.getElementsByTagName("svg");
      expect(svgs).toHaveLength(2);

      const lines = container.getElementsByClassName("recharts-line");
      expect(lines).toHaveLength(2);

      const referenceLines = container.getElementsByClassName("recharts-reference-line-line");
      expect(referenceLines).toHaveLength(2);

      const chartReferenceLineY1 = referenceLines[0]?.getAttribute("y1");
      const chartReferenceLineY2 = referenceLines[0]?.getAttribute("y2");

      const panoReferenceLineY1 = referenceLines[1]?.getAttribute("y1");
      const panoReferenceLineY2 = referenceLines[1]?.getAttribute("y2");

      // Reference lines are created on different scales (chart vs panorama) and
      // therefore have different values.
      expect(chartReferenceLineY1).not.toEqual(panoReferenceLineY1);
      expect(chartReferenceLineY2).not.toEqual(panoReferenceLineY2);
    });
  });

  describe("dragging the slide when start/endIndex are controlled from props", () => {
    test("should not snap the slide back to its original position on mouseup", () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush
            dataKey="value"
            x={100}
            y={50}
            width={400}
            height={40}
            startIndex={3}
            endIndex={6}
          />
        </BarChart>
      ));
      flush();

      const slide = container.querySelector(".recharts-brush-slide");
      assertNotNull(slide);
      const positionsOf = (): Array<string | null> =>
        Array.from(container.querySelectorAll(".recharts-brush-traveller")).map((element) =>
          element.getAttribute("aria-valuenow"),
        );

      slide.dispatchEvent(mouseEventWithPageX("mousedown", 200));
      flush();
      window.dispatchEvent(mouseEventWithPageX("mousemove", 220));
      flush();
      const positionsWhileDragging = positionsOf();

      window.dispatchEvent(mouseEventWithPageX("mouseup", 220));
      flush();
      const positionsAfterMouseUp = positionsOf();

      expect(positionsAfterMouseUp).toEqual(positionsWhileDragging);
    });
  });

  describe("dragging a traveller when start/endIndex are controlled with a signal in onChange", () => {
    // https://github.com/recharts/recharts/issues/2672
    const ControlledBrush = (): JSX.Element => {
      const [range, setRange] = createSignal({ startIndex: 0, endIndex: data.length - 1 });

      return (
        <>
          <BarChart width={400} height={100} data={data}>
            <Bar dataKey="value" isAnimationActive={false} />
            <Brush
              dataKey="value"
              x={100}
              y={50}
              width={400}
              height={40}
              startIndex={range().startIndex}
              endIndex={range().endIndex}
              onChange={({ startIndex, endIndex }) => setRange({ startIndex, endIndex })}
            />
          </BarChart>
          <output aria-label="selected range">{`${range().startIndex}-${range().endIndex}`}</output>
        </>
      );
    };

    test("should keep following the mouse past several data points instead of resetting", () => {
      const { container } = render(() => <ControlledBrush />);
      const traveller = container.querySelector(".recharts-brush-traveller");
      assertNotNull(traveller);
      const selectedRange = screen.getByLabelText("selected range");
      const selectedStartIndex = (): number => {
        const match = /^(\d+)-\d+$/.exec(selectedRange.textContent ?? "");
        if (!match) {
          throw new Error(
            `Expected the selected range to be "start-end", got "${selectedRange.textContent}"`,
          );
        }
        return Number(match[1]);
      };

      fireEvent.mouseDown(traveller);
      flush();
      const startIndexes: number[] = [];
      for (const clientX of [50, 100, 150, 200]) {
        fireEvent.mouseMove(traveller, { clientX });
        flush();
        startIndexes.push(selectedStartIndex());
      }
      fireEvent.mouseUp(traveller);
      flush();

      // Every move passes more data points, so the start index follows the mouse instead of
      // snapping back to its initial value after the first onChange.
      expect(startIndexes).toEqual([1, 3, 4, 6]);
      // Same selection as the uncontrolled Brush dragged by the same distance (see 'with panorama').
      expect(selectedRange).toHaveTextContent(`6-${data.length - 1}`);
    });
  });

  describe("panorama and state integration", () => {
    it("should select data from the parent chart", () => {
      const rootDataSpy = vi.fn();
      const panoramaDataSpy = vi.fn();

      const RootComp = () => {
        const isPanorama = useIsPanorama();
        const value = useAppSelector((state) => selectDisplayedData(state, "xAxis", 0, isPanorama));
        createEffect(value, (current) => rootDataSpy(current));
        return null;
      };

      const PanoramaComp = () => {
        const isPanorama = useIsPanorama();
        const value = useAppSelector((state) => selectDisplayedData(state, "xAxis", 1, isPanorama));
        createEffect(value, (current) => panoramaDataSpy(current));
        return null;
      };

      const { container } = render(() => (
        <ComposedChart
          height={100}
          width={200}
          margin={{ top: 10, right: 20, left: 30, bottom: 40 }}
          data={pageData}
        >
          <RootComp />
          <Brush>
            <ComposedChart>
              <PanoramaComp />
            </ComposedChart>
          </Brush>
        </ComposedChart>
      ));

      expectBrush(container, {
        height: "40",
        width: "150",
        x: "30",
        y: "20",
      });

      expect(rootDataSpy).toHaveBeenLastCalledWith(pageData);
      expect(panoramaDataSpy).toHaveBeenLastCalledWith(pageData);
    });

    it("should have its own viewBox, and its own YAxis range", () => {
      const rootViewBoxSpy = vi.fn();
      const rootYAxisRangeSpy = vi.fn();
      const panoramaViewBoxSpy = vi.fn();
      const panoramaYAxisRangeSpy = vi.fn();

      const RootComp = () => {
        createEffect(useViewBox(), (viewBox) => rootViewBoxSpy(viewBox));
        const value = useAppSelector((state) =>
          selectAxisRangeWithReverse(state, "yAxis", 0, false),
        );
        createEffect(value, (current) => rootYAxisRangeSpy(current));
        return null;
      };

      const PanoramaComp = () => {
        createEffect(useViewBox(), (viewBox) => panoramaViewBoxSpy(viewBox));
        const value = useAppSelector((state) =>
          selectAxisRangeWithReverse(state, "yAxis", 0, true),
        );
        createEffect(value, (current) => panoramaYAxisRangeSpy(current));
        return null;
      };

      const { container } = render(() => (
        <ComposedChart
          height={300}
          width={500}
          data={pageData}
          margin={{ top: 11, right: 22, left: 33, bottom: 44 }}
        >
          <RootComp />
          <Brush>
            <ComposedChart>
              <PanoramaComp />
            </ComposedChart>
          </Brush>
        </ComposedChart>
      ));

      expectBrush(container, {
        height: "40",
        width: "445",
        x: "33",
        y: "216",
      });

      expect(rootViewBoxSpy).toHaveBeenLastCalledWith({
        height: 205,
        width: 445,
        x: 33,
        y: 11,
      });
      expect(panoramaViewBoxSpy).toHaveBeenLastCalledWith({
        height: 38,
        width: 443,
        x: 1,
        y: 1,
      });

      expect(rootYAxisRangeSpy).toHaveBeenLastCalledWith([216, 11]);
      expect(panoramaYAxisRangeSpy).toHaveBeenLastCalledWith([39, 1]);
    });
  });

  describe("controlled startIndex and endIndex across data updates", () => {
    const ControlledBrushWithChangingData = (props: { children?: JSX.Element }): JSX.Element => {
      const [chartData, setChartData] = createSignal(data);
      return (
        <>
          <BarChart width={400} height={100} data={chartData()}>
            {props.children}
            <Brush
              dataKey="value"
              startIndex={2}
              endIndex={5}
              x={100}
              y={50}
              width={400}
              height={40}
            />
          </BarChart>
          <button type="button" onClick={() => setChartData(data.map((entry) => ({ ...entry })))}>
            change data
          </button>
        </>
      );
    };

    it("should preserve the controlled startIndex and endIndex when the data array identity changes but the length stays the same", () => {
      const renderTestCase = createSelectorTestCase(ControlledBrushWithChangingData);
      const { spy, container } = renderTestCase(selectChartDataWithIndexes);
      flush();

      expectLastCalledWith(spy, {
        chartData: data,
        dataStartIndex: 2,
        dataEndIndex: 5,
        computedData: undefined,
      });

      const button = container.querySelector("button");
      assertNotNull(button);
      fireEvent.click(button);
      flush();

      const lastCall = spy.mock.lastCall?.[0];
      expect(lastCall?.chartData).not.toBe(data);
      expect(lastCall?.dataStartIndex).toBe(2);
      expect(lastCall?.dataEndIndex).toBe(5);
    });
  });

  describe("startIndex and endIndex that are outside of the data", () => {
    test("should render finite positions instead of NaN", () => {
      const { container } = render(() => (
        <LineChart width={400} height={100} data={data}>
          <Line dataKey="value" isAnimationActive={false} />
          <Brush dataKey="value" startIndex={-3} endIndex={100} />
        </LineChart>
      ));

      const brushAttributes = Array.from(container.querySelectorAll(".recharts-brush *")).flatMap(
        (element) => Array.from(element.attributes).map((attribute) => attribute.value),
      );
      expect(brushAttributes.filter((value) => value.includes("NaN"))).toEqual([]);
      expect(container.querySelectorAll(".recharts-line-dot")).toHaveLength(data.length);
    });
  });

  describe("dy props", () => {
    it("should added its given y value", () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data}>
          <Brush dataKey="value" x={100} y={50} dy={30} width={400} height={40} />
        </BarChart>
      ));

      expectBrush(container, {
        height: "40",
        width: "400",
        x: "100",
        y: "80",
      });
    });

    it("should added its automatically calculated y value", () => {
      const { container } = render(() => (
        <BarChart width={400} height={100} data={data} margin={{ top: 0, bottom: 0 }}>
          <Brush dataKey="value" x={100} dy={30} width={400} height={40} />
        </BarChart>
      ));

      expectBrush(container, {
        height: "40",
        width: "400",
        x: "100",
        y: "90",
      });
    });
  });

  describe("when the selection is the first data point only", () => {
    const singlePointData = [{ value: 10 }, { value: 200 }, { value: 300 }, { value: 400 }];

    it("should compute the axis domain from the selected point alone", () => {
      const { container } = render(() => (
        <BarChart width={400} height={300} data={singlePointData}>
          <YAxis />
          <Bar dataKey="value" stackId="stack" />
          <Brush startIndex={0} endIndex={0} />
        </BarChart>
      ));

      expectYAxisTicks(container, [
        { textContent: "0", x: "57", y: "255" },
        { textContent: "3", x: "57", y: "192.5" },
        { textContent: "6", x: "57", y: "130" },
        { textContent: "9", x: "57", y: "67.5" },
        { textContent: "12", x: "57", y: "5" },
      ]);
    });
  });
});

// Parity: recharts hands the raw data value to `tickFormatter` and renders it as the Text child
// (vendor/recharts-reference/src/cartesian/Brush.tsx:375-380 getTextOfTick, :476-488). Expected values
// captured from recharts 3.11.3 in Chromium; the upstream spec has no case with Date/boolean/null data.
const tickValueData = [0, 1, 2, 3].map((i) => ({
  d: new Date(Date.UTC(2024, 0, 1 + i)),
  flag: i % 2 === 0,
  n: i === 1 ? null : i * 10,
  uv: i + 1,
}));

const brushTickTexts = (container: Element): Array<string | null> =>
  [...container.querySelectorAll(".recharts-brush-texts text")].map((t) => t.textContent);

describe("Brush tick text with non-primitive data values", () => {
  it("passes a Date value to tickFormatter, not the index", () => {
    const tickFormatter = vi.fn((value: unknown, index: number) =>
      value instanceof Date ? `D${value.getUTCDate()}` : `index ${index}`,
    );
    const { container } = render(() => (
      <LineChart width={400} height={200} data={tickValueData}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Brush dataKey="d" alwaysShowText tickFormatter={tickFormatter} />
      </LineChart>
    ));
    flush();
    expect(tickFormatter).toHaveBeenCalledWith(tickValueData[0]?.d, 0);
    expect(brushTickTexts(container)).toEqual(["D1", "D4"]);
  });

  it("renders a Date value as its string without a tickFormatter", () => {
    const { container } = render(() => (
      <LineChart width={400} height={200} data={tickValueData}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Brush dataKey="d" alwaysShowText />
      </LineChart>
    ));
    flush();
    expect(brushTickTexts(container)).toEqual([
      String(tickValueData[0]?.d),
      String(tickValueData[3]?.d),
    ]);
  });

  it("passes booleans and null through to tickFormatter", () => {
    const seen: unknown[] = [];
    render(() => (
      <LineChart width={400} height={200} data={tickValueData}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Brush
          dataKey="flag"
          alwaysShowText
          tickFormatter={(value) => {
            seen.push(value);
            return String(value);
          }}
        />
      </LineChart>
    ));
    render(() => (
      <LineChart width={400} height={200} data={tickValueData}>
        <Line dataKey="uv" isAnimationActive={false} />
        <Brush
          dataKey="n"
          startIndex={1}
          alwaysShowText
          tickFormatter={(value) => {
            seen.push(value);
            return String(value);
          }}
        />
      </LineChart>
    ));
    flush();
    expect(seen).toContain(true);
    expect(seen).toContain(false);
    expect(seen).toContain(null);
  });
});
