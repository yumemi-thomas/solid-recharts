// Touch spec for the Tooltip vertical (axis path): a touchmove activates the
// tooltip at the touched category, mirroring the hover path through
// selectActivePropsFromChartPointer → setMouseOverAxisIndex.
import { describe, expect, it, vi } from "vitest";
import { flush } from "solid-js";
import { render, fireEvent } from "@solidjs/testing-library";
import { LineChart, Line, XAxis, Tooltip, type TooltipProps } from "../../src";
import { assertNotNull } from "../helper/assertNotNull";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";
import { expectTooltipNotVisible, expectTooltipPayload } from "./Tooltip/tooltipTestHelpers";
import { PageData } from "../_data";

describe("<Tooltip /> touch (axis)", () => {
  it("activates the tooltip at the touched category", () => {
    const { container } = render(() => (
      <LineChart
        width={400}
        height={400}
        data={PageData}
        margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
      >
        <XAxis dataKey="name" />
        <Line dataKey="uv" stroke="#ff7300" />
        <Tooltip />
      </LineChart>
    ));
    flush();

    const wrapper = container.querySelector(".recharts-wrapper") as Element;
    expect(container.querySelectorAll(".recharts-tooltip-item")).toHaveLength(0);

    // Touch over index 2 ("Page C") at x = 164 (point scale over [20, 380]).
    fireEvent.touchMove(wrapper, { touches: [{ clientX: 164, clientY: 200 }] });
    // touchmove is throttled to an animation frame by default, same as mousemove
    vi.runOnlyPendingTimers();
    flush();

    expect(container.querySelector(".recharts-tooltip-label")?.textContent).toBe("Page C");
    const values = [...container.querySelectorAll(".recharts-tooltip-item-value")].map(
      (n) => n.textContent,
    );
    expect(values).toEqual(["300"]);
  });
});

// recharts covers these with a browser test (test-vr/tests/AreaChart/tooltipTap.spec-vr.tsx).
describe("<Tooltip /> after a touch tap", () => {
  function renderWithTooltip(tooltipProps: Pick<TooltipProps, "trigger">) {
    mockGetBoundingClientRect({ width: 100, height: 100 });
    const onMouseLeave = vi.fn();
    const { container, unmount } = render(() => (
      <LineChart width={400} height={400} data={PageData} onMouseLeave={onMouseLeave}>
        <XAxis dataKey="name" />
        <Line dataKey="uv" isAnimationActive={false} />
        <Tooltip {...tooltipProps} isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    const wrapper = container.querySelector(".recharts-wrapper");
    assertNotNull(wrapper);

    const settle = (): void => {
      vi.runOnlyPendingTimers();
      flush();
    };
    return {
      container,
      onMouseLeave,
      unmount,
      /** The compatibility events that a browser sends after a tap. */
      tap: (pointerType: string): void => {
        const coordinates = { clientX: 200, clientY: 200 };
        fireEvent.mouseMove(wrapper, coordinates);
        fireEvent(
          wrapper,
          new PointerEvent("click", { bubbles: true, pointerType, ...coordinates }),
        );
        settle();
      },
      leave: (): void => {
        fireEvent.mouseLeave(wrapper);
        settle();
      },
      pointer: (type: string, target: Element): void => {
        fireEvent(target, new PointerEvent(type, { bubbles: true, composed: true }));
        settle();
      },
      wrapper,
    };
  }

  it("keeps the tooltip through the mouseleave that follows the tap", () => {
    const chart = renderWithTooltip({});
    chart.tap("touch");
    chart.leave();
    expectTooltipPayload(chart.container, "Page C", ["uv : 300"]);
    expect(chart.onMouseLeave).toHaveBeenCalledTimes(1);
  });

  it.each(["pointerdown", "pointermove"])(
    "hides the tooltip on %s outside of the chart",
    (type) => {
      const chart = renderWithTooltip({});
      chart.tap("touch");
      chart.leave();

      chart.pointer(type, chart.wrapper);
      expectTooltipPayload(chart.container, "Page C", ["uv : 300"]);

      chart.pointer(type, document.body);
      expectTooltipNotVisible(chart.container);
    },
  );

  it("hides the tooltip on mouseleave after a mouse click", () => {
    const chart = renderWithTooltip({});
    chart.tap("mouse");
    expectTooltipPayload(chart.container, "Page C", ["uv : 300"]);
    chart.leave();
    expectTooltipNotVisible(chart.container);
  });

  it("stops listening to the document when the chart unmounts", () => {
    const chart = renderWithTooltip({});
    chart.tap("touch");
    chart.unmount();
    expect(() => chart.pointer("pointerdown", document.body)).not.toThrow();
  });
});
