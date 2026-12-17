// Ported from recharts 3.11.3 test/polar/Pie/PiePaddingAngleAnimation.spec.tsx.
import { createSignal, flush, For } from "solid-js";
import { describe, expect, it } from "vitest";
import { render } from "@solidjs/testing-library";
import { Pie, PieChart, Cell } from "../../../src";
import { AnimationControllerProvider } from "../../../src/animation/useAnimationController";
import { MockControllerAnimationManager } from "../../animation/mockControllerAnimationManager";
import { selectPieSectors, getPieSectorAngles } from "../../helper/expectPieSectors";
import { assertNotNull } from "../../helper/assertNotNull";

describe("Pie paddingAngle animation", () => {
  /*
   * Regression test for https://github.com/recharts/recharts/issues/5307
   * When a segment's value changes to or from zero, its paddingAngle changes too
   * (segments with a value of zero get no leading padding). The animation used to apply
   * the new paddingAngle immediately on the first frame instead of interpolating it,
   * which threw off the position of every sector after it - including the closing gap
   * of the very last sector, wrapping back around to the first one.
   */
  const dataWithNonZeroMiddle = [
    { name: "A", value: 40 },
    { name: "Z", value: 10 },
    { name: "B", value: 50 },
  ];
  const dataWithZeroMiddle = [
    { name: "A", value: 40 },
    { name: "Z", value: 0 },
    { name: "B", value: 60 },
  ];

  function renderTestCase() {
    const animationManager = new MockControllerAnimationManager("pie-padding");
    const [data, setData] = createSignal(dataWithNonZeroMiddle);
    const toggle = () =>
      setData((prev) =>
        prev === dataWithNonZeroMiddle ? dataWithZeroMiddle : dataWithNonZeroMiddle,
      );
    const { container } = render(() => (
      <AnimationControllerProvider value={animationManager.factory}>
        <button type="button" onClick={toggle}>
          toggle
        </button>
        <PieChart width={100} height={100}>
          <Pie data={data()} dataKey="value" isAnimationActive paddingAngle={10}>
            <For each={data()}>{() => <Cell />}</For>
          </Pie>
        </PieChart>
      </AnimationControllerProvider>
    ));
    flush();
    return { container, animationManager };
  }

  it("should keep the closing gap between the last and first sector stable while a middle value animates to zero", async () => {
    const { container, animationManager } = renderTestCase();
    await animationManager.completeAnimation();

    const button = container.querySelector("button");
    assertNotNull(button);
    button.click();
    flush();

    const getLastEndAngle = (): number => {
      const lastSector = getPieSectorAngles(selectPieSectors(container)).at(-1);
      assertNotNull(lastSector);
      return lastSector.endAngle;
    };
    const closingGaps: number[] = [];
    for (const progress of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      await animationManager.setAnimationProgress(progress);
      flush();
      closingGaps.push(360 - getLastEndAngle());
    }
    await animationManager.completeAnimation();
    flush();
    closingGaps.push(360 - getLastEndAngle());

    // The closing gap should stay close to the configured paddingAngle (10) throughout,
    // not collapse partway through the transition.
    closingGaps.forEach((gap) => {
      expect(gap).toBeGreaterThan(9.9);
      expect(gap).toBeLessThanOrEqual(10);
    });
  });
});
