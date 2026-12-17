// Ported from recharts 3.11.3 test/cartesian/Bar/Bar.rerenderStability.spec.tsx.
//
// Solid components do not run again when the component around them updates. What stays the same is that a
// signal read in the children evaluates them again and creates new elements, with the same values: that
// is what `rerenderSameComponent` does here.
import { createSignal, flush, For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Bar, BarChart, Cell, LabelList, Tooltip } from "../../../src";
import { AnimationControllerProvider } from "../../../src/animation/useAnimationController";
import { MockControllerAnimationManager } from "../../animation/mockControllerAnimationManager";
import { PageData } from "../../_data";
import { mockGetBoundingClientRect } from "../../helper/mockGetBoundingClientRect";
import { showTooltipOnCoordinate } from "../../component/Tooltip/tooltipTestHelpers";
import { barChartMouseHoverTooltipSelector } from "../../component/Tooltip/tooltipMouseHoverSelectors";

const smallerData = PageData.slice(0, 2);

const onAnimationStart = vi.fn();
const onAnimationEnd = vi.fn();

function getLabels(container: Element): ReadonlyArray<string> {
  return Array.from(container.querySelectorAll(".recharts-label-list text")).map(
    (text) => text.textContent ?? "",
  );
}

function getBarFills(container: Element): ReadonlyArray<string | null> {
  return Array.from(container.querySelectorAll(".recharts-bar-rectangle path")).map((bar) =>
    bar.getAttribute("fill"),
  );
}

function renderAnimated(chart: () => JSX.Element) {
  const manager = new MockControllerAnimationManager("bar-anim");
  const { container } = render(() => (
    <AnimationControllerProvider value={manager.factory}>{chart()}</AnimationControllerProvider>
  ));
  flush();
  const completeAnimation = async (): Promise<void> => {
    await manager.completeAnimation();
    flush();
  };
  return { container, completeAnimation };
}

describe("Bar should not re-animate when the surrounding component re-renders", () => {
  beforeEach(() => {
    onAnimationStart.mockClear();
    onAnimationEnd.mockClear();
    mockGetBoundingClientRect({ width: 400, height: 400 });
  });

  describe("without Cell children", () => {
    function renderTestCase() {
      const [version, setVersion] = createSignal(0);
      const labelLists = () => (version() >= 0 ? <LabelList dataKey="pv" /> : null);
      const result = renderAnimated(() => (
        <BarChart width={400} height={400} data={smallerData}>
          <Bar
            dataKey="pv"
            activeBar={{ fill: "red" }}
            onAnimationStart={onAnimationStart}
            onAnimationEnd={onAnimationEnd}
          >
            {labelLists()}
          </Bar>
          <Tooltip />
        </BarChart>
      ));
      const rerenderSameComponent = (): void => {
        setVersion((prev) => prev + 1);
        flush();
      };
      return { ...result, rerenderSameComponent };
    }

    it("should keep the labels rendered and not restart the animation", async () => {
      const { container, completeAnimation, rerenderSameComponent } = renderTestCase();
      await completeAnimation();

      expect(getLabels(container)).toEqual(["2400", "4567"]);
      expect(onAnimationStart).toHaveBeenCalledTimes(1);
      expect(onAnimationEnd).toHaveBeenCalledTimes(1);

      rerenderSameComponent();

      expect(getLabels(container)).toEqual(["2400", "4567"]);
      expect(onAnimationStart).toHaveBeenCalledTimes(1);
      expect(onAnimationEnd).toHaveBeenCalledTimes(1);
    });

    it("should not restart the animation when hovering over the chart", async () => {
      const { container, completeAnimation } = renderTestCase();
      await completeAnimation();

      showTooltipOnCoordinate(container, barChartMouseHoverTooltipSelector, {
        clientX: 100,
        clientY: 200,
      });
      showTooltipOnCoordinate(container, barChartMouseHoverTooltipSelector, {
        clientX: 300,
        clientY: 200,
      });

      expect(getLabels(container)).toEqual(["2400", "4567"]);
      expect(onAnimationStart).toHaveBeenCalledTimes(1);
      expect(onAnimationEnd).toHaveBeenCalledTimes(1);
    });
  });

  describe("with Cell children", () => {
    function renderTestCase() {
      const [fills, setFills] = createSignal<ReadonlyArray<{ fill: string }>>([
        { fill: "green" },
        { fill: "blue" },
      ]);
      const result = renderAnimated(() => (
        <BarChart width={400} height={400} data={smallerData}>
          <Bar dataKey="pv" onAnimationStart={onAnimationStart} onAnimationEnd={onAnimationEnd}>
            <LabelList dataKey="pv" />
            <For each={fills()}>{(cell) => <Cell fill={cell.fill} />}</For>
          </Bar>
        </BarChart>
      ));
      const rerender = (nextFills: ReadonlyArray<string>): void => {
        // New objects, so that For creates new Cells.
        setFills(nextFills.map((fill) => ({ fill })));
        flush();
      };
      return { ...result, rerender };
    }

    it("should keep the labels rendered and not restart the animation", async () => {
      const { container, completeAnimation, rerender } = renderTestCase();
      await completeAnimation();

      expect(getBarFills(container)).toEqual(["green", "blue"]);
      expect(getLabels(container)).toEqual(["2400", "4567"]);
      expect(onAnimationStart).toHaveBeenCalledTimes(1);

      rerender(["green", "blue"]);

      expect(getBarFills(container)).toEqual(["green", "blue"]);
      expect(getLabels(container)).toEqual(["2400", "4567"]);
      expect(onAnimationStart).toHaveBeenCalledTimes(1);
    });

    it("should still apply new Cell props when they actually change", async () => {
      const { container, completeAnimation, rerender } = renderTestCase();
      await completeAnimation();

      expect(getBarFills(container)).toEqual(["green", "blue"]);

      rerender(["orange", "purple"]);
      await completeAnimation();

      expect(getBarFills(container)).toEqual(["orange", "purple"]);
    });
  });
});
