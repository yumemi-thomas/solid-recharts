// Ported from recharts 3.11.3 test/animation/JavascriptAnimate.progress.spec.tsx.
// A function child runs again when the time changes, not on every render of a parent, so the counts that
// include React's re-renders are left out.
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { JavascriptAnimate } from "../../src/animation/JavascriptAnimate";
import { CompositeAnimationManager } from "./compositeAnimationManager";

describe("JavascriptAnimate progress", () => {
  it("should call the function child with the current time", async () => {
    const animationManager = new CompositeAnimationManager();
    const child = vi.fn();

    render(() => (
      <JavascriptAnimate
        animationId="1"
        easing="linear"
        duration={500}
        animationController={animationManager.factory}
      >
        {child}
      </JavascriptAnimate>
    ));

    expect(child).toHaveBeenLastCalledWith(0);
    expect(child).toHaveBeenCalledTimes(1);

    await animationManager.setAnimationProgress(0.3);
    expect(child).toHaveBeenLastCalledWith(0.3);
    expect(child).toHaveBeenCalledTimes(2);

    await animationManager.setAnimationProgress(0.7);
    expect(child).toHaveBeenLastCalledWith(0.7);
    expect(child).toHaveBeenCalledTimes(3);
  });

  describe("when easing changes in the middle of the animation", () => {
    it("should update the child with the new time and unfortunately it jumps in the middle", async () => {
      const animationManager = new CompositeAnimationManager();
      const child = vi.fn();

      const [easing, setEasing] = createSignal<"linear" | "ease-out">("linear");
      render(() => (
        <JavascriptAnimate
          animationId="1"
          easing={easing()}
          duration={500}
          animationController={animationManager.factory}
        >
          {child}
        </JavascriptAnimate>
      ));

      expect(child).toHaveBeenLastCalledWith(0);
      expect(child).toHaveBeenCalledTimes(1);

      await animationManager.setAnimationProgress(0.3);

      expect(child).toHaveBeenLastCalledWith(0.3);

      // Change "to" in the middle of the animation
      setEasing("ease-out");
      flush();

      // the animation now is at the exact same point as before the props change, and will start progressing from there
      expect(child).toHaveBeenLastCalledWith(0.3);

      await animationManager.setAnimationProgress(0.7);

      expect(child).toHaveBeenLastCalledWith(expect.closeTo(0.87, 2));

      await animationManager.setAnimationProgress(1);

      expect(child).toHaveBeenLastCalledWith(1);
    });
  });
});
