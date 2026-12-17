// Port of recharts 3.11.3 test/cartesian/Scatter.spec.tsx. Custom shapes and lines use the function
// form, because a Solid element cannot be cloned.
import { describe, expect, it, test, vi } from "vitest";
import { createEffect, createSignal, flush } from "solid-js";
import {
  Scatter,
  ScatterChart,
  ScatterProps,
  ScatterShapeProps,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "../../src";
import { assertNotNull } from "../helper/assertNotNull";
import { expectScatterPoints } from "../helper/expectScatterPoints";
import { rechartsTestRender } from "../helper/rechartsTestRender";
import { expectTooltipPayload, showTooltip } from "../component/Tooltip/tooltipTestHelpers";
import { scatterChartMouseHoverTooltipSelector } from "../component/Tooltip/tooltipMouseHoverSelectors";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { expectLastCalledWith } from "../helper/expectLastCalledWith";
import { fireEvent, render } from "@solidjs/testing-library";
import { dataWithSpecialNameAndFillProperties, PageData } from "../_data";
import { useAppSelector } from "../../src/state/hooks";
import { selectUnfilteredCartesianItems } from "../../src/state/selectors/axisSelectors";
import { selectTooltipPayload } from "../../src/state/selectors/tooltipSelectors";
import { selectActiveTooltipPayload } from "../../src/state/selectors/tooltipSelectors";

describe("<Scatter />", () => {
  const data = [
    { cx: 10, cy: 50, size: 64, payload: { x: 12, y: 23, z: 78 } },
    { cx: 50, cy: 50, size: 64, payload: { x: 12, y: 23, z: 78 } },
    { cx: 90, cy: 50, size: 64, payload: { x: 12, y: 23, z: 78 } },
    { cx: 130, cy: 50, size: 64, payload: { x: 12, y: 23, z: 78 } },
    { cx: 170, cy: 50, size: 64, payload: { x: 12, y: 23, z: 78 } },
  ];

  test("Render symbols in a simple Scatter", () => {
    const { container } = render(() => (
      <ScatterChart width={500} height={500}>
        <Scatter data={data} dataKey="cx" />
      </ScatterChart>
    ));

    expectScatterPoints(container, [
      {
        cx: "54",
        cy: "467.77777777777777",
        d: "M0,0",
        height: "9.0270333367641",
        transform: "translate(54, 467.77777777777777)",
        width: "9.0270333367641",
      },
      {
        cx: "152",
        cy: "358.8888888888889",
        d: "M0,0",
        height: "9.0270333367641",
        transform: "translate(152, 358.8888888888889)",
        width: "9.0270333367641",
      },
      {
        cx: "250",
        cy: "250",
        d: "M0,0",
        height: "9.0270333367641",
        transform: "translate(250, 250)",
        width: "9.0270333367641",
      },
      {
        cx: "348",
        cy: "141.11111111111111",
        d: "M0,0",
        height: "9.0270333367641",
        transform: "translate(348, 141.11111111111111)",
        width: "9.0270333367641",
      },
      {
        cx: "446",
        cy: "32.222222222222236",
        d: "M0,0",
        height: "9.0270333367641",
        transform: "translate(446, 32.222222222222236)",
        width: "9.0270333367641",
      },
    ]);
  });

  test("Can render in custom component", () => {
    const CustomScatter = (props: ScatterProps) => {
      return <Scatter {...props} />;
    };

    const { container } = render(() => (
      <ScatterChart width={500} height={500}>
        <CustomScatter data={[]} />
      </ScatterChart>
    ));

    expectScatterPoints(container, []);
  });

  test("Don't render any symbols when data is empty", () => {
    const { container } = render(() => (
      <ScatterChart width={500} height={500}>
        <Scatter data={[]} />
      </ScatterChart>
    ));

    expectScatterPoints(container, []);
  });

  test("Render customized symbols when shape is set to be a function", () => {
    const renderCustomizedShape = ({ cx, cy }: { cx?: number; cy?: number }) => (
      <circle cx={cx} cy={cy} r={5} class="customized-shape" />
    );
    const { container } = render(() => (
      <ScatterChart width={500} height={500}>
        <Scatter
          isAnimationActive={false}
          shape={renderCustomizedShape}
          data={data}
          dataKey="size"
        />
      </ScatterChart>
    ));

    expect(container.querySelectorAll(".customized-shape")).toHaveLength(data.length);
  });

  test("Render customized line when line is set to be a function", () => {
    const renderCustomizedLine = () => <path d="M0,0L200,200" class="customized-line" />;
    const { container } = render(() => (
      <ScatterChart width={500} height={500}>
        <Scatter isAnimationActive={false} line={renderCustomizedLine} data={data} dataKey="size" />
      </ScatterChart>
    ));

    expect(container.querySelectorAll(".customized-line")).toHaveLength(1);
  });

  test("mouse enter or mouse leave a symbol", () => {
    const onClick = vi.fn();
    const onMouseEnter = vi.fn();
    const onMouseLeave = vi.fn();

    const { container } = render(() => (
      <ScatterChart width={500} height={500}>
        <Scatter
          isAnimationActive={false}
          data={data}
          dataKey="cx"
          onClick={onClick}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        />
      </ScatterChart>
    ));
    // recharts binds the handlers on the symbol via React synthetic delegation; the
    // Solid port binds them on the wrapping `.recharts-scatter-symbol` Layer <g>. Since
    // mouseEnter/mouseLeave do not bubble in the DOM, fire on that carrier element (the
    // 5th symbol's <g>) — harness-only swap of the queried element.
    const symbol = container.querySelectorAll(".recharts-scatter-symbol")[4];
    assertNotNull(symbol);
    fireEvent.mouseEnter(symbol);
    expect(onMouseEnter).toHaveBeenCalled();
    fireEvent.mouseLeave(symbol);
    expect(onMouseLeave).toHaveBeenCalled();
    fireEvent.click(symbol);
    expect(onClick).toHaveBeenCalled();
  });

  it("should implicitly read `fill` property from the data array but not `name`", () => {
    const view = render(() => (
      <ScatterChart width={500} height={500} data={dataWithSpecialNameAndFillProperties}>
        <Scatter dataKey="value" />
      </ScatterChart>
    ));
    const { container } = view;
    expect.soft(view.queryByText("name1")).not.toBeInTheDocument();
    expect.soft(view.queryByText("name2")).not.toBeInTheDocument();
    expect.soft(view.queryByText("name3")).not.toBeInTheDocument();
    expect.soft(view.queryByText("name4")).not.toBeInTheDocument();
    expect.soft(container.querySelector('[fill="fill1"]')).toBeInTheDocument();
    expect.soft(container.querySelector('[fill="fill2"]')).toBeInTheDocument();
    expect.soft(container.querySelector('[fill="fill3"]')).toBeInTheDocument();
    expect.soft(container.querySelector('[fill="fill4"]')).toBeInTheDocument();
  });

  describe("with explicit ID prop", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <ScatterChart width={500} height={500}>
        <Scatter isAnimationActive={false} data={data} dataKey="cx" id="test-scatter-id" />
        <XAxis allowDataOverflow />
        {props.children}
      </ScatterChart>
    ));

    it("should pass id prop to an element in the DOM", () => {
      const { container } = renderTestCase();

      const scatter = container.querySelector("#test-scatter-id");
      assertNotNull(scatter);
      expect(scatter.tagName).toBe("g");
      expect(scatter.classList.value).toBe("recharts-layer recharts-scatter");
    });

    it("should set the ID on the clipPath, if it needs clipping", () => {
      const { container } = renderTestCase();

      const clipPath = container.querySelector("#clipPath-test-scatter-id");
      assertNotNull(clipPath);
      expect(clipPath.tagName).toBe("clipPath");
    });
  });

  describe("state integration", () => {
    it("should publish its configuration to redux store, and update it when the props change", () => {
      const settingsSpy = vi.fn();
      const Comp = (): null => {
        const items = useAppSelector(selectUnfilteredCartesianItems);
        createEffect(items, (value) => settingsSpy(value));
        return null;
      };
      const [name, setName] = createSignal<string | undefined>(undefined);
      render(() => (
        <ScatterChart height={400} width={400}>
          <Scatter
            data={data}
            dataKey="cx"
            xAxisId="xaxis id"
            yAxisId="yaxis id"
            zAxisId="zaxis id"
            name={name()}
          />
          <Comp />
        </ScatterChart>
      ));
      flush();

      const expected = {
        name: undefined,
        tooltipType: undefined,
        id: expect.stringMatching("scatter-"),
        isPanorama: false,
        type: "scatter",
        data,
        dataKey: "cx",
        hide: false,
        xAxisId: "xaxis id",
        yAxisId: "yaxis id",
        zAxisId: "zaxis id",
      };
      expect(settingsSpy).toHaveBeenLastCalledWith([expected]);

      setName("new name");
      flush();

      expect(settingsSpy).toHaveBeenLastCalledWith([{ ...expected, name: "new name" }]);
    });
  });

  describe("events", () => {
    const firstPointItem = {
      cx: 54,
      cy: 467.77777777777777,
      height: 9.0270333367641,
      node: { x: 10, y: 10, z: "-" },
      payload: {
        cx: 10,
        cy: 50,
        payload: { x: 12, y: 23, z: 78 },
        size: 64,
      },
      size: 0,
      tooltipPayload: [
        {
          dataKey: "cx",
          name: undefined,
          payload: {
            cx: 10,
            cy: 50,
            payload: { x: 12, y: 23, z: 78 },
            size: 64,
          },
          type: undefined,
          unit: "",
          value: 10,
          graphicalItemId: expect.stringMatching(/^recharts-scatter-.+/),
        },
        {
          dataKey: "cx",
          name: undefined,
          payload: {
            cx: 10,
            cy: 50,
            payload: { x: 12, y: 23, z: 78 },
            size: 64,
          },
          type: undefined,
          unit: "",
          value: 10,
          graphicalItemId: expect.stringMatching(/^recharts-scatter-.+/),
        },
      ],
      tooltipPosition: { x: 54, y: 467.77777777777777 },
      width: 9.0270333367641,
      x: 49.48648333161795,
      y: 463.2642611093957,
    };

    // recharts uses userEvent.click; the established Solid harness convention swaps
    // userEvent → fireEvent.click (the dispatch hook fires (data, index, event)).
    it("should fire onClick event when clicking on a scatter point", () => {
      const handleClick = vi.fn();
      const { container } = render(() => (
        <ScatterChart width={500} height={500}>
          <Scatter data={data} dataKey="cx" onClick={handleClick} />
        </ScatterChart>
      ));

      const scatterPoints = container.querySelectorAll(".recharts-symbols");
      const firstPoint = scatterPoints[0];
      assertNotNull(firstPoint);
      fireEvent.click(firstPoint);
      expect(handleClick).toHaveBeenCalledTimes(1);
      expectLastCalledWith(handleClick, firstPointItem, 0, expect.any(Object));
    });

    it("should fire onMouseOver and onMouseOut events when hovering over a scatter point", () => {
      const handleMouseOver = vi.fn();
      const handleMouseOut = vi.fn();
      const { container } = render(() => (
        <ScatterChart width={500} height={500}>
          <Scatter
            data={data}
            dataKey="cx"
            onMouseOver={handleMouseOver}
            onMouseOut={handleMouseOut}
          />
        </ScatterChart>
      ));

      const firstPoint = container.querySelector(".recharts-symbols");
      assertNotNull(firstPoint);
      fireEvent.mouseOver(firstPoint);
      expect(handleMouseOver).toHaveBeenCalledTimes(1);
      expectLastCalledWith(handleMouseOver, firstPointItem, 0, expect.any(Object));

      fireEvent.mouseOut(firstPoint);
      expect(handleMouseOut).toHaveBeenCalledTimes(1);
      expectLastCalledWith(handleMouseOut, firstPointItem, 0, expect.any(Object));
    });

    it("should fire onTouchMove and onTouchEnd events when touching a scatter point", () => {
      const handleTouchMove = vi.fn();
      const handleTouchEnd = vi.fn();
      const { container } = render(() => (
        <ScatterChart width={500} height={500}>
          <Scatter
            data={data}
            dataKey="cx"
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          />
        </ScatterChart>
      ));

      const firstPoint = container.querySelector(".recharts-symbols");
      assertNotNull(firstPoint);
      fireEvent.touchMove(firstPoint, { touches: [{ clientX: 200, clientY: 200 }] });
      expect(handleTouchMove).toHaveBeenCalledTimes(1);
      expectLastCalledWith(handleTouchMove, firstPointItem, 0, expect.any(Object));

      fireEvent.touchEnd(firstPoint);
      expect(handleTouchEnd).toHaveBeenCalledTimes(1);
      expectLastCalledWith(handleTouchEnd, firstPointItem, 0, expect.any(Object));
    });
  });

  describe("Tooltip integration", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <ScatterChart width={100} height={100}>
        <Scatter isAnimationActive={false} data={PageData} />
        <XAxis dataKey="uv" />
        <YAxis dataKey="pv" />
        {props.children}
      </ScatterChart>
    ));

    it("should return tooltip payload", () => {
      const { spy } = renderTestCase((state) => selectTooltipPayload(state, "axis", "hover", "0"));
      expectLastCalledWith(spy, [
        {
          color: undefined,
          dataKey: "uv",
          fill: undefined,
          graphicalItemId: expect.stringMatching(/^recharts-scatter-.+/),
          hide: false,
          name: "uv",
          nameKey: undefined,
          payload: {
            amt: 2400,
            name: "Page A",
            pv: 2400,
            uv: 400,
          },
          stroke: undefined,
          strokeWidth: undefined,
          type: undefined,
          unit: "",
          value: 400,
        },
        {
          color: undefined,
          dataKey: "pv",
          fill: undefined,
          graphicalItemId: expect.stringMatching(/^recharts-scatter-.+/),
          hide: false,
          name: "pv",
          nameKey: undefined,
          payload: {
            amt: 2400,
            name: "Page A",
            pv: 2400,
            uv: 400,
          },
          stroke: undefined,
          strokeWidth: undefined,
          type: undefined,
          unit: "",
          value: 2400,
        },
      ]);
    });

    describe("Multiple Scatter components tooltip filtering", () => {
      /**
       * https://github.com/recharts/recharts/pull/6537
       * https://github.com/recharts/recharts/issues/6075
       */
      it("should only show tooltip data from the hovered Scatter component", () => {
        const data01 = [
          { x: 10, y: 20, z: 30 },
          { x: 20, y: 30, z: 40 },
        ];
        const data02 = [
          { x: 15, y: 25, z: 35 },
          { x: 25, y: 35, z: 45 },
        ];

        const renderTooltipTestCase = createSelectorTestCase((props) => (
          <ScatterChart width={400} height={400}>
            <XAxis dataKey="x" type="number" allowDecimals={false} />
            <YAxis dataKey="y" type="number" allowDecimals={false} />
            <ZAxis dataKey="z" type="number" range={[64, 144]} />
            <Tooltip cursor={false} />
            <Scatter name="A school" data={data01} fill="#8884d8" />
            <Scatter name="B school" data={data02} fill="#82ca9d" />
            {props.children}
          </ScatterChart>
        ));

        const { container, spy } = renderTooltipTestCase(selectActiveTooltipPayload);

        const scatterPoints = container.querySelectorAll(".recharts-scatter-symbol");
        fireEvent.mouseEnter(scatterPoints[0]!);
        flush();

        const payloadFromFirstScatter = spy.mock.calls.at(-1)?.[0];
        assertNotNull(payloadFromFirstScatter);
        expect(payloadFromFirstScatter).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ payload: expect.objectContaining(data01[0]) }),
          ]),
        );
        expect(payloadFromFirstScatter).not.toEqual(
          expect.arrayContaining([
            expect.objectContaining({ payload: expect.objectContaining(data02[0]) }),
          ]),
        );

        fireEvent.mouseEnter(scatterPoints[2]!);
        flush();

        const payloadFromSecondScatter = spy.mock.calls.at(-1)?.[0];
        assertNotNull(payloadFromSecondScatter);
        expect(payloadFromSecondScatter).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ payload: expect.objectContaining(data02[0]) }),
          ]),
        );
        expect(payloadFromSecondScatter).not.toEqual(
          expect.arrayContaining([
            expect.objectContaining({ payload: expect.objectContaining(data01[0]) }),
          ]),
        );
      });
    });
  });

  describe("active shape", () => {
    it("should only re-render the active and previously-active points when hovering, not all points", () => {
      const shapeSpy = vi.fn((_props: ScatterShapeProps) => <circle r={5} cx={0} cy={0} />);
      const pointCount = 20;
      const scatterData = Array.from({ length: pointCount }, (_, i) => ({
        x: i * 50,
        y: i * 50,
        z: 100,
      }));

      const { container } = render(() => (
        <ScatterChart width={1000} height={1000}>
          <XAxis type="number" dataKey="x" />
          <YAxis type="number" dataKey="y" />
          <Scatter
            isAnimationActive={false}
            data={scatterData}
            shape={shapeSpy}
            activeShape={{ fill: "red" }}
          />
        </ScatterChart>
      ));
      flush();
      expect(shapeSpy).toHaveBeenCalledTimes(pointCount);

      for (const index of [0, 5]) {
        shapeSpy.mockClear();
        const symbol = container.querySelectorAll(".recharts-scatter-symbol")[index];
        assertNotNull(symbol);
        fireEvent.mouseEnter(symbol);
        flush();
        expect(shapeSpy.mock.calls.length).toBeLessThanOrEqual(2);
      }
    });
  });

  describe("with a z value of 0", () => {
    type ZDatum = { x: number; y: number; z?: number | null };
    type RenderedPoint = { size: number | undefined; z: ReadonlyArray<unknown> };

    const zData: ReadonlyArray<ZDatum> = [
      { x: 1, y: 1, z: -10 },
      { x: 2, y: 2, z: 0 },
      { x: 3, y: 3, z: 10 },
    ];

    function renderPoints(points: ReadonlyArray<ZDatum>): ReadonlyArray<RenderedPoint> {
      const rendered: Array<RenderedPoint> = [];
      rechartsTestRender(() => (
        <ScatterChart width={400} height={400}>
          <XAxis dataKey="x" type="number" />
          <YAxis dataKey="y" type="number" />
          <ZAxis dataKey="z" type="number" range={[100, 1000]} />
          <Scatter
            data={points}
            isAnimationActive={false}
            shape={(props: ScatterShapeProps) => {
              rendered.push({
                size: props.size,
                z: (props.tooltipPayload ?? [])
                  .filter((entry) => entry.dataKey === "z")
                  .map((entry) => entry.value),
              });
              return <g />;
            }}
          />
        </ScatterChart>
      ));
      return rendered;
    }

    it("should size the bubble by the z scale", () => {
      expect(renderPoints(zData).map((point) => point.size)).toEqual([100, 550, 1000]);
    });

    it("should put z in the tooltip payload", () => {
      expect(renderPoints(zData).map((point) => point.z)).toEqual([[-10], [0], [10]]);
    });

    it("should show z in the tooltip on hover", () => {
      const { container } = render(() => (
        <ScatterChart width={400} height={400}>
          <XAxis dataKey="x" type="number" />
          <YAxis dataKey="y" type="number" />
          <ZAxis dataKey="z" type="number" range={[100, 1000]} />
          <Tooltip />
          <Scatter data={zData} isAnimationActive={false} />
        </ScatterChart>
      ));
      showTooltip(container, `${scatterChartMouseHoverTooltipSelector}:nth-child(2)`);
      expectTooltipPayload(container, "", ["x : 2", "y : 2", "z : 0"]);
    });

    it.each([undefined, null, NaN])(
      "should keep the smallest size and no z in the tooltip when z is %s",
      (missing) => {
        const points = renderPoints([
          { x: 1, y: 1, z: -10 },
          { x: 2, y: 2, z: missing },
          { x: 3, y: 3, z: 10 },
        ]);
        expect(points).toEqual([
          { size: 100, z: [-10] },
          { size: 100, z: [] },
          { size: 1000, z: [10] },
        ]);
      },
    );
  });
});
