// Port of recharts 3.11.3 test/cartesian/ReferenceDot.spec.tsx. The cases that give `label` or
// `shape` as a React element use the function form, because a Solid element cannot be cloned.
import { describe, expect, it, test, vi } from "vitest";
import { createEffect, createSignal, flush, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { fireEvent, render } from "@solidjs/testing-library";
import {
  Bar,
  BarChart,
  Brush,
  LineChart,
  ReferenceDot,
  XAxis,
  YAxis,
  type DotProps,
  type IfOverflow,
} from "../../src";
import { useAppSelector } from "../../src/state/hooks";
import { selectReferenceDotsByAxis } from "../../src/state/selectors/axisSelectors";
import { svgPropertiesAndEvents } from "../../src/util/svgPropertiesAndEvents";
import { assertNotNull } from "../helper/assertNotNull";

describe("<ReferenceDot />", () => {
  const data = [
    { name: "201102", uv: -6.11, pv: 0 },
    { name: "201103", uv: 0.39, pv: 0 },
    { name: "201104", uv: -1.37, pv: 0 },
    { name: "201105", uv: 1.16, pv: 0 },
    { name: "201106", uv: 1.29, pv: 0 },
    { name: "201107", uv: 0.09, pv: 0 },
    { name: "201108", uv: 0.53, pv: 0 },
    { name: "201109", uv: 2.52, pv: 0 },
    { name: "201110", uv: 0.79, pv: 0 },
    { name: "201111", uv: 2.94, pv: 0 },
    { name: "201112", uv: 4.3, pv: 0 },
  ];

  test("Render 1 dot and 1 label in ReferenceDot", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot x="201106" y={3} stroke="#666" label="201106" />
      </BarChart>
    ));
    flush();

    expect(
      container.querySelectorAll(".recharts-reference-dot .recharts-reference-dot-dot"),
    ).toHaveLength(1);
    const labels = container.querySelectorAll(".recharts-label");
    expect(labels).toHaveLength(1);
    const label = labels[0]!;
    expect
      .soft(label.getAttributeNames().sort())
      .toEqual(["class", "offset", "style", "text-anchor", "x", "y"]);
    expect(label.getAttribute("x")).toEqual("472.72727272727275");
    expect(label.getAttribute("y")).toEqual("86.66666666666667");
    expect(label).toHaveStyle({ fill: "#808080" });
    expect(label.getAttribute("class")).toEqual("recharts-text recharts-label");
    expect(label.getAttribute("text-anchor")).toEqual("middle");
    expect(label.textContent).toEqual("201106");
  });

  test("Don't render any dot or label when reference dot is outside domain in ReferenceDot", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} orientation="right" />
        <Bar dataKey="uv" />
        <ReferenceDot x="201106" y={20} stroke="#666" label="201106" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
  });

  test("Don't render any dot or label when x is not defined", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot y={3} stroke="#666" label="201106" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
  });

  test("Don't render any dot or label when y is not defined", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot x="201104" stroke="#666" label="201106" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
  });

  it("should render dot and label even when yAxis is not present", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <Bar dataKey="uv" />
        <ReferenceDot x="201104" y={3} stroke="#666" label="201106" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(1);
  });

  it('adds a clipPath attribute when ifOverflow is "hidden"', () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot x="201106" y={20} stroke="#666" label="201106" ifOverflow="hidden" />
      </BarChart>
    ));
    flush();

    expect(
      container.querySelectorAll(".recharts-reference-dot-dot")[0]!.getAttribute("clip-path"),
    ).toMatch(/url\(#recharts(\d+)-clip\)/);
  });

  test("Render 1 line and 1 label when ifOverflow is `extendDomain` in ReferenceDot", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot x="201106" y={20} stroke="#666" label="201106" ifOverflow="extendDomain" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(1);
  });

  test("Render custom label when label is set to be a function", () => {
    const renderLabel = () => <text class="customized-label">Custom Text</text>;

    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot
          x="201106"
          y={20}
          stroke="#666"
          label={renderLabel}
          ifOverflow="extendDomain"
        />
      </BarChart>
    ));
    flush();

    expect(container.querySelector(".customized-label")?.textContent).toEqual("Custom Text");
  });

  test("Don't render any label when label is a plain object", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot x="201106" y={20} stroke="#666" ifOverflow="extendDomain" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
  });

  test("Don't render any dot when x or y is not specified", () => {
    const { container } = render(() => (
      <BarChart
        width={1100}
        height={250}
        barGap={2}
        barSize={6}
        data={data}
        margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
      >
        <XAxis dataKey="name" />
        <YAxis tickCount={7} />
        <Bar dataKey="uv" />
        <ReferenceDot x="201106" stroke="#666" ifOverflow="extendDomain" />
        <ReferenceDot y={20} stroke="#666" ifOverflow="extendDomain" />
      </BarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
  });

  describe("shape as a function", () => {
    it("should render whatever the shape returns, and pass in extra sneaky props", () => {
      const { container } = render(() => (
        <BarChart
          width={1100}
          height={250}
          barGap={2}
          barSize={6}
          data={data}
          margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
        >
          <XAxis dataKey="name" />
          <YAxis tickCount={7} />
          <Bar dataKey="uv" />
          <ReferenceDot
            x="201106"
            y={20}
            stroke="#666"
            fill="#999"
            r={6}
            fillOpacity="0.3"
            shape={(dotProps: DotProps) => (
              <circle {...svgPropertiesAndEvents({ ...dotProps })} class="custom-dot" />
            )}
            ifOverflow="extendDomain"
          />
        </BarChart>
      ));
      flush();
      const myCustomDot = container.querySelector(".custom-dot");
      assertNotNull(myCustomDot);
      expect(myCustomDot).toBeInTheDocument();
      expect
        .soft(myCustomDot.getAttributeNames().sort())
        .toEqual([
          "class",
          "cx",
          "cy",
          "fill",
          "fill-opacity",
          "r",
          "stroke",
          "stroke-width",
          "x",
          "y",
        ]);
      expect.soft(myCustomDot.getAttribute("fill")).toEqual("#999");
      expect.soft(myCustomDot.getAttribute("r")).toEqual("6");
      expect.soft(myCustomDot.getAttribute("cx")).toEqual("472.72727272727275");
      expect.soft(myCustomDot.getAttribute("cy")).toEqual("20");
      expect.soft(myCustomDot.getAttribute("stroke")).toEqual("#666");
      expect.soft(myCustomDot.getAttribute("stroke-width")).toEqual("1");
      expect.soft(myCustomDot.getAttribute("fill-opacity")).toEqual("0.3");
      expect.soft(myCustomDot.getAttribute("class")).toEqual("custom-dot");
      expect.soft(myCustomDot.getAttribute("x")).toEqual("201106");
      expect.soft(myCustomDot.getAttribute("y")).toEqual("20");
    });
  });

  describe("shape as a component", () => {
    it("should render whatever the component returns, and pass in props", () => {
      const shapeSpy = vi.fn();
      const Shape = (props: DotProps): JSX.Element => {
        shapeSpy(untrack(() => ({ ...props })));
        return <circle class="custom-dot" />;
      };
      const { container } = render(() => (
        <BarChart
          width={1100}
          height={250}
          barGap={2}
          barSize={6}
          data={data}
          margin={{ top: 20, right: 60, bottom: 0, left: 20 }}
        >
          <XAxis dataKey="name" />
          <YAxis tickCount={7} />
          <Bar dataKey="uv" />
          <ReferenceDot
            x="201106"
            y={20}
            stroke="#666"
            fill="#999"
            r={6}
            fillOpacity="0.3"
            shape={Shape}
            ifOverflow="extendDomain"
          />
        </BarChart>
      ));
      flush();
      const myCustomDot = container.querySelector(".custom-dot");
      assertNotNull(myCustomDot);
      expect(myCustomDot).toBeInTheDocument();
      expect(shapeSpy).toHaveBeenCalled();
      for (const [shapeProps] of shapeSpy.mock.calls) {
        expect(shapeProps).toEqual({
          clipPath: undefined,
          cx: 472.72727272727275,
          cy: 20,
          fill: "#999",
          fillOpacity: "0.3",
          r: 6,
          stroke: "#666",
          strokeWidth: 1,
          x: "201106",
          y: 20,
        });
      }
      expect.soft(myCustomDot.getAttributeNames().sort()).toEqual(["class"]);
      expect.soft(myCustomDot.getAttribute("class")).toEqual("custom-dot");
    });
  });

  describe("events", () => {
    it("should fire event handlers when provided", () => {
      const onClick = vi.fn();
      const onMouseEnter = vi.fn();
      const onMouseLeave = vi.fn();
      const onMouseOver = vi.fn();
      const onMouseOut = vi.fn();
      const onMouseMove = vi.fn();
      const onTouchStart = vi.fn();
      const onTouchMove = vi.fn();
      const onTouchEnd = vi.fn();

      const { container } = render(() => (
        <LineChart width={100} height={100} data={[{ x: 1, y: 1 }]}>
          <YAxis dataKey="y" />
          <XAxis dataKey="x" />
          <ReferenceDot
            x={1}
            y={1}
            r={3}
            onClick={onClick}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            onMouseOver={onMouseOver}
            onMouseOut={onMouseOut}
            onMouseMove={onMouseMove}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          />
        </LineChart>
      ));
      flush();

      const dot = container.querySelector(".recharts-reference-dot .recharts-dot");
      assertNotNull(dot);

      const expectedDotProps = {
        class: "recharts-reference-dot-dot",
        clipPath: undefined,
        cx: 80,
        cy: 5,
        fill: "#fff",
        fillOpacity: 1,
        onClick,
        onMouseEnter,
        onMouseLeave,
        onMouseMove,
        onMouseOut,
        onMouseOver,
        onTouchEnd,
        onTouchMove,
        onTouchStart,
        r: 3,
        stroke: "#ccc",
        strokeWidth: 1,
        x: 1,
        y: 1,
      };

      fireEvent.click(dot);
      expect(onClick).toHaveBeenCalledTimes(1);
      expect(onClick).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "click" }),
      );

      fireEvent.mouseEnter(dot);
      expect(onMouseEnter).toHaveBeenCalledTimes(1);
      expect(onMouseEnter).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "mouseenter" }),
      );

      fireEvent.mouseOver(dot);
      expect(onMouseOver).toHaveBeenCalledTimes(1);
      expect(onMouseOver).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "mouseover" }),
      );

      fireEvent.mouseLeave(dot);
      expect(onMouseLeave).toHaveBeenCalledTimes(1);
      expect(onMouseLeave).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "mouseleave" }),
      );

      fireEvent.mouseOut(dot);
      expect(onMouseOut).toHaveBeenCalledTimes(1);
      expect(onMouseOut).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "mouseout" }),
      );

      fireEvent.mouseMove(dot);
      expect(onMouseMove).toHaveBeenCalledTimes(1);
      expect(onMouseMove).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "mousemove" }),
      );

      fireEvent.touchStart(dot);
      expect(onTouchStart).toHaveBeenCalledTimes(1);
      expect(onTouchStart).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "touchstart" }),
      );

      fireEvent.touchMove(dot);
      expect(onTouchMove).toHaveBeenCalledTimes(1);
      expect(onTouchMove).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "touchmove" }),
      );

      fireEvent.touchEnd(dot);
      expect(onTouchEnd).toHaveBeenCalledTimes(1);
      expect(onTouchEnd).toHaveBeenLastCalledWith(
        expectedDotProps,
        expect.objectContaining({ type: "touchend" }),
      );
    });

    it("should fire mousedown and mouseup handlers props-first", () => {
      const onMouseDown = vi.fn();
      const onMouseUp = vi.fn();
      const { container } = render(() => (
        <LineChart width={100} height={100} data={[{ x: 1, y: 1 }]}>
          <YAxis dataKey="y" />
          <XAxis dataKey="x" />
          <ReferenceDot x={1} y={1} r={3} onMouseDown={onMouseDown} onMouseUp={onMouseUp} />
        </LineChart>
      ));
      flush();

      const dot = container.querySelector(".recharts-reference-dot .recharts-dot");
      assertNotNull(dot);

      fireEvent.mouseDown(dot);
      expect(onMouseDown).toHaveBeenCalledTimes(1);
      expect(onMouseDown).toHaveBeenLastCalledWith(
        expect.objectContaining({ cx: 80, cy: 5, r: 3 }),
        expect.objectContaining({ type: "mousedown" }),
      );

      fireEvent.mouseUp(dot);
      expect(onMouseUp).toHaveBeenCalledTimes(1);
      expect(onMouseUp).toHaveBeenLastCalledWith(
        expect.objectContaining({ cx: 80, cy: 5, r: 3 }),
        expect.objectContaining({ type: "mouseup" }),
      );
    });
  });

  describe("state integration", () => {
    it("should report its settings to Redux state, and remove it after removing from DOM", () => {
      const dotSpy = vi.fn();
      const [showDot, setShowDot] = createSignal(true);
      const Comp = (): null => {
        const dots = useAppSelector((state) => selectReferenceDotsByAxis(state, "yAxis", 0));
        createEffect(
          () => dots(),
          (v) => dotSpy(v),
        );
        return null;
      };
      render(() => (
        <LineChart width={100} height={100}>
          <YAxis />
          <XAxis />
          <Show when={showDot()}>
            <ReferenceDot x={1} y="categorical data item" r={3} ifOverflow="extendDomain" />
          </Show>
          <Comp />
        </LineChart>
      ));
      flush();

      expect(dotSpy).toHaveBeenLastCalledWith([
        {
          // `id` is a documented Solid deviation: recharts matches reference
          // elements by object identity, but Solid store proxies break that, so
          // the port mints a stable id for proxy-safe removal.
          id: expect.stringMatching(/^recharts-reference-dot-/),
          x: 1,
          y: "categorical data item",
          r: 3,
          xAxisId: 0,
          yAxisId: 0,
          ifOverflow: "extendDomain",
        },
      ]);

      setShowDot(false);
      flush();

      expect(dotSpy).toHaveBeenLastCalledWith([]);
    });
  });

  describe("when a coordinate is not a category on the axis", () => {
    test.each(["discard", "hidden", "visible", "extendDomain"] satisfies ReadonlyArray<IfOverflow>)(
      "should not render a dot when x is not on the XAxis and ifOverflow=%s",
      (ifOverflow) => {
        const { container } = render(() => (
          <BarChart
            width={400}
            height={300}
            data={data}
            margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          >
            <XAxis dataKey="name" />
            <YAxis />
            <Bar dataKey="uv" isAnimationActive={false} />
            <ReferenceDot x="201201" y={0} ifOverflow={ifOverflow} />
          </BarChart>
        ));
        expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
      },
    );

    test.each(["discard", "hidden", "visible", "extendDomain"] satisfies ReadonlyArray<IfOverflow>)(
      "should not render a dot when x is outside the brushed range and ifOverflow=%s",
      (ifOverflow) => {
        const { container } = render(() => (
          <BarChart width={400} height={300} data={data}>
            <XAxis dataKey="name" />
            <YAxis />
            <Bar dataKey="uv" isAnimationActive={false} />
            <ReferenceDot x="201102" y={0} ifOverflow={ifOverflow} />
            <Brush dataKey="name" startIndex={4} endIndex={8} />
          </BarChart>
        ));
        expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
      },
    );

    test.each(["discard", "hidden", "visible", "extendDomain"] satisfies ReadonlyArray<IfOverflow>)(
      "should not render a dot when y is not a category on the YAxis and ifOverflow=%s",
      (ifOverflow) => {
        const { container } = render(() => (
          <BarChart
            width={400}
            height={300}
            data={data}
            layout="vertical"
            margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          >
            <XAxis type="number" />
            <YAxis type="category" dataKey="name" />
            <Bar dataKey="uv" isAnimationActive={false} />
            <ReferenceDot x={0} y="201201" ifOverflow={ifOverflow} />
          </BarChart>
        ));
        expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(0);
      },
    );

    it("should still render a dot when both coordinates are on the axes", () => {
      const { container } = render(() => (
        <BarChart width={400} height={300} data={data}>
          <XAxis dataKey="name" />
          <YAxis />
          <Bar dataKey="uv" isAnimationActive={false} />
          <ReferenceDot x="201106" y={0} />
          <Brush dataKey="name" startIndex={4} endIndex={8} />
        </BarChart>
      ));
      expect(container.querySelectorAll(".recharts-reference-dot-dot")).toHaveLength(1);
    });

    it("should still render a dot when a numeric coordinate is outside the domain and ifOverflow is visible", () => {
      const { container } = render(() => (
        <BarChart width={400} height={300} data={data}>
          <XAxis dataKey="name" />
          <YAxis />
          <Bar dataKey="uv" isAnimationActive={false} />
          <ReferenceDot x="201106" y={20} ifOverflow="visible" />
        </BarChart>
      ));
      const dot = container.querySelector(".recharts-reference-dot-dot");
      expect(dot).not.toBeNull();
      expect(Number(dot?.getAttribute("cx"))).toBeGreaterThan(0);
    });
  });
});
