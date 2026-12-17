// Ported from recharts 3.11.3 test/cartesian/Funnel.spec.tsx.
// Tier A (byte-identical DOM assertions). Harness deltas: React `className` →
// Solid `class`; `<Cell key=…>` → no key (Solid has no list key prop); the
// `rerender(...)` reversed case → a `reversed` signal updated in place (Solid
// reacts to state changes, there is no rerender). The pure `computeFunnelTrapezoids`
// case is unchanged.
import { describe, expect, it, vi } from "vitest";
import { createSignal, flush, For } from "solid-js";
import {
  Cell,
  Funnel,
  FunnelChart,
  FunnelProps,
  FunnelTrapezoidItem,
  LabelList,
  Tooltip,
} from "../../src";
import { showTooltip } from "../component/Tooltip/tooltipTestHelpers";
import { funnelChartMouseHoverTooltipSelector } from "../component/Tooltip/tooltipMouseHoverSelectors";
import { computeFunnelTrapezoids } from "../../src/cartesian/Funnel";
import { assertNotNull } from "../helper/assertNotNull";
import { fireEvent, render } from "@solidjs/testing-library";

const data = [
  { value: 100, name: "展现" },
  { value: 80, name: "点击" },
  { value: 50, name: "访问" },
  { value: 40, name: "咨询" },
  { value: 26, name: "订单" },
];

describe("<Funnel />", () => {
  it("Render 5 Trapezoid in a simple funnel", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={data} />
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
  });

  it("Render 5 Trapezoid with animation in a simple funnel", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={data} isAnimationActive />
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
  });

  it("Can render in a custom component", () => {
    const CustomFunnel = (props: FunnelProps) => {
      return <Funnel {...props} />;
    };

    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <CustomFunnel dataKey="value" data={data} isAnimationActive />
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
  });

  it("Renders each data row's `name` as an SVG attribute on the trapezoid path", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={data} isAnimationActive={false} />
      </FunnelChart>
    ));

    const paths = container.querySelectorAll(".recharts-funnel-trapezoid path");
    expect(paths).toHaveLength(data.length);
    paths.forEach((path, i) => {
      expect(path.getAttribute("name")).toBe(data[i]?.name);
    });
  });

  it("Don't render any Trapezoid when data is empty", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={[]} />
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(0);
  });

  it("Don't render any Trapezoid when set hide", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={data} hide />
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(0);
  });

  it("active shape in simple funnel", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel
          dataKey="value"
          data={data}
          isAnimationActive={false}
          activeShape={(payload: FunnelTrapezoidItem) => (
            <rect
              class="custom-active-shape"
              x={payload.x}
              y={payload.y}
              height={payload.height}
              width={payload.upperWidth}
              fill="red"
              stroke-width="4"
              stroke="#fff"
            />
          )}
        >
          <For each={data}>{() => <Cell />}</For>
        </Funnel>
      </FunnelChart>
    ));

    expect(container.querySelectorAll(".custom-active-shape")).toHaveLength(0);

    showTooltip(container, funnelChartMouseHoverTooltipSelector);

    expect(container.querySelectorAll(".custom-active-shape")).toHaveLength(1);

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
  });

  it("should render active shape for the Tooltip defaultIndex", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel
          dataKey="value"
          data={data}
          isAnimationActive={false}
          activeShape={{ fill: "red" }}
        />
        <Tooltip defaultIndex={1} />
      </FunnelChart>
    ));
    flush();

    const trapezoids = container.querySelectorAll(".recharts-funnel-trapezoid");
    expect(trapezoids).toHaveLength(data.length);
    const activeShapes = container.querySelectorAll(".recharts-active-shape");
    expect(activeShapes).toHaveLength(1);
    const [activeShape] = activeShapes;
    assertNotNull(activeShape);
    expect(trapezoids.item(1).contains(activeShape)).toBe(true);
    expect(activeShape.querySelector(".recharts-trapezoid")).toHaveAttribute("fill", "red");
  });

  it("should not render active shape for the Tooltip defaultIndex when activeShape is not set", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={data} isAnimationActive={false} />
        <Tooltip defaultIndex={1} />
      </FunnelChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-active-shape")).toHaveLength(0);
  });

  it("Renders funnel custom cell in simple FunnelChart", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={300}>
        <Funnel dataKey="value" data={data} isAnimationActive={false}>
          <For each={data}>{() => <Cell class="custom-cell" />}</For>
        </Funnel>
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
  });

  it("Renders funnel custom label in simple FunnelChart", () => {
    const { container } = render(() => (
      <FunnelChart width={500} height={300}>
        <Funnel dataKey="value" data={data} isAnimationActive={false}>
          <LabelList
            position="right"
            fill="#000"
            stroke="#000"
            dataKey="name"
            class="custom-label"
          />
        </Funnel>
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
    expect(container.querySelectorAll(".custom-label")).toHaveLength(data.length);
  });

  it("should assert the differences between a normal and reversed Funnel", () => {
    const [reversed, setReversed] = createSignal(false);
    const { container } = render(() => (
      <FunnelChart width={500} height={300}>
        <Funnel dataKey="value" data={data} isAnimationActive={false} reversed={reversed()} />
      </FunnelChart>
    ));

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
    const firstTrapezoid = container.getElementsByClassName("recharts-trapezoid")[0]!;
    expect(firstTrapezoid.getAttribute("x")).toEqual("5");
    expect(firstTrapezoid.getAttribute("y")).toEqual("5");

    // add the reversed prop (Solid reacts to the state change; flush the deferred
    // propagation so the recomputed trapezoids are committed to the DOM)
    setReversed(true);
    flush();

    expect(container.getElementsByClassName("recharts-funnel-trapezoid")).toHaveLength(data.length);
    const firstTrapezoidReversed = container.getElementsByClassName("recharts-trapezoid")[0]!;
    expect(firstTrapezoidReversed.getAttribute("x")).toEqual("54");
    expect(firstTrapezoidReversed.getAttribute("y")).toEqual("237");
  });

  it("should not produce NaN when all data values are 0", () => {
    const zeroData = [
      { value: 0, name: "A" },
      { value: 0, name: "B" },
      { value: 0, name: "C" },
    ];
    const offset = {
      left: 10,
      top: 20,
      width: 400,
      height: 300,
      right: 10,
      bottom: 10,
      brushBottom: 0,
    };

    const trapezoids = computeFunnelTrapezoids({
      dataKey: "value",
      nameKey: "name",
      displayedData: zeroData,
      tooltipType: undefined,
      lastShapeType: "triangle",
      reversed: false,
      offset,
      customWidth: undefined,
      graphicalItemId: "test-funnel",
    });

    expect(trapezoids).toHaveLength(zeroData.length);

    trapezoids.forEach((trapezoid) => {
      expect(trapezoid.x).toBe(offset.left);
      expect(trapezoid.upperWidth).toBe(0);
      expect(trapezoid.lowerWidth).toBe(0);
      expect(Number.isFinite(trapezoid.x)).toBe(true);
      expect(Number.isFinite(trapezoid.y)).toBe(true);
      expect(Number.isFinite(trapezoid.upperWidth)).toBe(true);
      expect(Number.isFinite(trapezoid.lowerWidth)).toBe(true);
      expect(Number.isFinite(trapezoid.height)).toBe(true);
    });
  });

  it("should give the stage above a null value a lowerWidth of 0", () => {
    const offset = {
      left: 10,
      top: 20,
      width: 400,
      height: 300,
      right: 10,
      bottom: 10,
      brushBottom: 0,
    };

    const trapezoids = computeFunnelTrapezoids({
      dataKey: "value",
      nameKey: "name",
      displayedData: [
        { value: 100, name: "A" },
        { value: null, name: "B" },
        { value: 50, name: "C" },
      ],
      tooltipType: undefined,
      lastShapeType: "triangle",
      reversed: false,
      offset,
      customWidth: undefined,
      graphicalItemId: "test-funnel",
    });

    expect(trapezoids.map(({ upperWidth, lowerWidth }) => ({ upperWidth, lowerWidth }))).toEqual([
      { upperWidth: 400, lowerWidth: 0 },
      { upperWidth: 0, lowerWidth: 200 },
      { upperWidth: 200, lowerWidth: 0 },
    ]);
  });

  it("should draw the stage above a null value", () => {
    const nullData = [
      { value: 100, name: "A" },
      { value: null, name: "B" },
      { value: 50, name: "C" },
    ];
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel dataKey="value" data={nullData} isAnimationActive={false} />
      </FunnelChart>
    ));

    const paths = container.querySelectorAll(".recharts-funnel-trapezoid path");
    expect(paths).toHaveLength(3);
    paths.forEach((path) => {
      expect(path.getAttribute("d")).not.toContain("NaN");
    });
  });

  // Port regression: the item data had no id, and a set id went to every trapezoid path.
  it("passes the Funnel id in the item data, not to the trapezoid paths", () => {
    const clicked: FunnelTrapezoidItem[] = [];
    const { container } = render(() => (
      <FunnelChart width={500} height={500}>
        <Funnel
          id="my-funnel"
          dataKey="value"
          data={data}
          isAnimationActive={false}
          onClick={(item) => clicked.push(item)}
        />
      </FunnelChart>
    ));
    const trapezoid = container.querySelector(".recharts-funnel-trapezoid");
    assertNotNull(trapezoid);
    fireEvent.click(trapezoid);
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.id).toBe("my-funnel");
    expect(container.querySelectorAll(".recharts-funnel-trapezoid [id]")).toHaveLength(0);
  });

  // recharts spreads the data entry into the trapezoid (Funnel.tsx:918), and Trapezoid applies its
  // className (Trapezoid.tsx:134, 173). Data keeps recharts' shape, so `className` works.
  it("puts the className of a data entry on its trapezoid", () => {
    const { container } = render(() => (
      <FunnelChart width={300} height={200}>
        <Funnel
          dataKey="value"
          data={[
            { name: "A", value: 3, className: "fa" },
            { name: "B", value: 2, class: "fb", className: "ignored" },
          ]}
          isAnimationActive={false}
        />
      </FunnelChart>
    ));
    flush();
    expect(container.querySelector('path[name="A"]')?.getAttribute("class")).toBe(
      "recharts-trapezoid fa",
    );
    expect(container.querySelector('path[name="B"]')?.getAttribute("class")).toBe(
      "recharts-trapezoid fb",
    );
  });

  // recharts builds a trapezoid from its view box, name, val, tooltip fields, the data entry
  // (without `width`), payload and view boxes (Funnel.tsx:902-925): no `value` key of its own.
  it("gives an item no value key when its data entry has none", () => {
    const onClick = vi.fn();
    const { container } = render(() => (
      <FunnelChart width={400} height={400}>
        <Funnel
          data={[
            { name: "A", uv: 400 },
            { name: "B", uv: 300 },
          ]}
          dataKey="uv"
          isAnimationActive={false}
          onClick={onClick}
        />
      </FunnelChart>
    ));
    flush();
    const trapezoid = container.querySelectorAll(".recharts-funnel-trapezoid")[1];
    assertNotNull(trapezoid);
    fireEvent.click(trapezoid);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[0]).toHaveProperty("val", 300);
    expect(onClick.mock.calls[0]?.[0]).not.toHaveProperty("value");
  });
});
