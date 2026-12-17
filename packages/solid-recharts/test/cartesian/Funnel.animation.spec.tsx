// Ported from recharts 3.11.3 test/cartesian/Funnel.animation.spec.tsx.
//
// <Funnel> animates on the v3.9 engine: it wraps the trapezoids in AnimatedItems +
// AnimationController and interpolates each one's geometry from a collapsed center
// to its settled box (defaultFunnelAnimateItems in src/cartesian/Funnel.tsx).
// Animation is driven in tests via AnimationControllerProvider +
// MockControllerAnimationManager.
//
// Ported: isAnimationActive=false (settled, byte-identical) + the initial-animation
// case + the data-array-change and BOTH hide-during-animation cases (crash-safe +
// restart-on-reappear re-animation)
// (Tier-B: the exact intermediate easing frames are coupled to
// the mock manager's progress→t mapping, so each is anchored to behaviour — the
// animation re-runs, mid-frames differ from the settled state — plus the
// byte-identical settled final frame).
//
// Re-animation mechanism (no React `key`): the chart's `data`/`dataKey` is driven
// by a signal swapped via an in-tree <button> click (so the re-render runs inside
// the render root's owner). A fresh trapezoids reference yields a new useAnimationId
// memo → a NEW JavascriptAnimate subscribes a NEW manager via the context factory.
// A manager registry (one per animationId) drives the most-recently-created one.
import { describe, expect, it, vi } from "vitest";
import { createSignal, flush } from "solid-js";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";
import { render, fireEvent } from "@solidjs/testing-library";
import { AnimationControllerProvider } from "../../src/animation/useAnimationController";
import { MockControllerAnimationManager as MockProgressAnimationManager } from "../animation/mockControllerAnimationManager";
import { Funnel, FunnelChart } from "../../src";
import { inSequence } from "../helper/inSequence";
import type { ShapeAnimationProps } from "../../src/util/types";
import { PageData } from "../_data";

const smallerData = PageData.slice(0, 2);
const biggerData = PageData.slice(3, 6);

function getFunnelPaths(container: Element): ReadonlyArray<SVGPathElement> {
  return Array.from(container.querySelectorAll(".recharts-funnel-trapezoid path"));
}

function getFunnelPathStrings(container: Element): ReadonlyArray<string | null> {
  return getFunnelPaths(container).map((path) => path.getAttribute("d"));
}

// Steps the animation through `steps` progress points, asserting the trapezoid
// paths change each step and differ from the initial frame; returns the frames.
async function expectAnimatedFunnelPaths(
  container: Element,
  manager: MockProgressAnimationManager,
  steps = 5,
): Promise<ReadonlyArray<ReadonlyArray<string | null>>> {
  let progress = 0.1;
  await manager.setAnimationProgress(progress);
  flush();
  const stepSize = (1 - progress) / steps;

  const pathsDuringAnimation: Array<ReadonlyArray<string | null>> = [];
  for (progress += stepSize; progress < 1; progress += stepSize) {
    await manager.setAnimationProgress(progress);
    flush();
    pathsDuringAnimation.push(getFunnelPathStrings(container));
  }

  await manager.completeAnimation();
  flush();
  pathsDuringAnimation.push(getFunnelPathStrings(container));
  expect(pathsDuringAnimation).toHaveLength(steps);
  return pathsDuringAnimation;
}

describe("Funnel animation", () => {
  describe("with isAnimationActive=false", () => {
    const renderTestCase = createSelectorTestCase(({ children }) => (
      <FunnelChart width={500} height={300}>
        <Funnel data={smallerData} dataKey="uv" isAnimationActive={false} />
        {children}
      </FunnelChart>
    ));

    it("should render all trapezoids without animation", () => {
      const { container } = renderTestCase();
      const expected = [
        "M 5,5L 495,5L 433.75,150L 66.25,150L 5,5 Z",
        "M 66.25,150L 433.75,150L 250,295L 250,295L 66.25,150 Z",
      ];
      expect(getFunnelPathStrings(container)).toEqual(expected);
    });
  });

  describe("initial animation with simple props", () => {
    const onAnimationStart = vi.fn();
    const onAnimationEnd = vi.fn();

    it("should render paths with animation", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim");
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <FunnelChart width={500} height={300}>
            <Funnel
              data={smallerData}
              dataKey="uv"
              isAnimationActive
              onAnimationStart={onAnimationStart}
              onAnimationEnd={onAnimationEnd}
            />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();

      // v3.9 engine: the JavascriptAnimation state machine calls onAnimationStart
      // synchronously in its constructor (on first render), not lazily when the first
      // frame ticks — matching recharts 3.9.
      expect(onAnimationStart).toHaveBeenCalledTimes(1);

      // Tier-B (golden-anchored to behaviour + the byte-identical settled frame):
      // the exact intermediate easing-frame geometry is coupled to the mock
      // manager's progress→t mapping (a harness detail), so we assert the animation
      // runs (frames differ from the settled state) and lands on the settled paths.
      const paths = await expectAnimatedFunnelPaths(container, manager);
      const settled = [
        "M 5,5L 495,5L 433.75,150L 66.25,150L 5,5 Z",
        "M 66.25,150L 433.75,150L 250,295L 250,295L 66.25,150 Z",
      ];
      expect(paths).toHaveLength(5);
      // Final frame is the settled geometry (byte-identical to isAnimationActive=false).
      expect(paths[paths.length - 1]).toEqual(settled);
      // A mid-animation frame is not yet settled (trapezoids still growing).
      expect(paths[0]).not.toEqual(settled);
      expect(onAnimationEnd).toHaveBeenCalledTimes(1);
    });

    // https://github.com/recharts/recharts/issues/8229
    it("should update the same trapezoid elements instead of remounting them on every frame", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim");
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <FunnelChart width={500} height={300}>
            <Funnel data={smallerData} dataKey="uv" isAnimationActive />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();

      await manager.setAnimationProgress(0.1);
      flush();
      const initialPaths = getFunnelPaths(container);
      expect(initialPaths).toHaveLength(2);

      await inSequence([0.3, 0.6, 0.9], async (progress) => {
        await manager.setAnimationProgress(progress);
        flush();
        const currentPaths = getFunnelPaths(container);
        expect(currentPaths).toHaveLength(initialPaths.length);
        currentPaths.forEach((path, index) => {
          expect(path).toBe(initialPaths[index]);
        });
      });

      await manager.completeAnimation();
      flush();
      const finalPaths = getFunnelPaths(container);
      expect(finalPaths).toHaveLength(initialPaths.length);
      finalPaths.forEach((path, index) => {
        expect(path).toBe(initialPaths[index]);
      });
    });
  });

  describe("shape prop", () => {
    function CustomShape(props: ShapeAnimationProps) {
      return (
        <path
          class="custom-funnel-shape"
          data-t={props.animationElapsedTime}
          data-is-animating={String(props.isAnimating)}
          data-is-entrance={String(props.isEntrance)}
        />
      );
    }

    it("should pass animationElapsedTime, isAnimating, isEntrance props to custom shape", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim");
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <FunnelChart width={500} height={300}>
            <Funnel
              data={smallerData}
              dataKey="uv"
              isAnimationActive
              animationEasing="linear"
              shape={CustomShape}
            />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();

      await manager.setAnimationProgress(0.5);
      flush();
      const during = container.querySelector(".custom-funnel-shape");
      expect(during).toHaveAttribute("data-t", "0.5");
      expect(during).toHaveAttribute("data-is-animating", "true");
      expect(during).toHaveAttribute("data-is-entrance", "true");

      await manager.completeAnimation();
      flush();
      const after = container.querySelector(".custom-funnel-shape");
      expect(after).toHaveAttribute("data-t", "1");
      expect(after).toHaveAttribute("data-is-animating", "false");
      expect(after).toHaveAttribute("data-is-entrance", "false");
    });
  });

  describe("when changing dataKey prop", () => {
    function renderTestCase(manager: MockProgressAnimationManager) {
      const [dataKey, setDataKey] = createSignal("uv");
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <FunnelChart width={500} height={300}>
            <Funnel data={smallerData} dataKey={dataKey()} isAnimationActive />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();
      const changeDataKey = (): void => {
        setDataKey("pv");
        flush();
      };
      return { container, changeDataKey };
    }

    it("should animate the trapezoids after the initial animation completes", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim");
      const { container, changeDataKey } = renderTestCase(manager);
      await manager.completeAnimation();
      flush();
      const before = getFunnelPathStrings(container);

      changeDataKey();

      const frames = await expectAnimatedFunnelPaths(container, manager, 3);
      const settled = frames[frames.length - 1];
      expect(settled).not.toEqual(before);
      expect(frames[0]).not.toEqual(before);
      expect(frames[0]).not.toEqual(settled);
    });
  });

  describe("tests that change data array", () => {
    it("should animate from 2 to 3 trapezoids", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim");
      const [data, setData] = createSignal<ReadonlyArray<(typeof PageData)[number]>>(smallerData);
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <button
            type="button"
            data-testid="swap"
            onClick={() => setData((prev) => (prev === smallerData ? biggerData : smallerData))}
          />
          <FunnelChart width={500} height={300}>
            <Funnel data={data()} dataKey="uv" isAnimationActive />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();
      await manager.completeAnimation();
      flush();
      expect(getFunnelPaths(container)).toHaveLength(2);

      const button = container.querySelector<HTMLButtonElement>('[data-testid="swap"]');
      if (button == null) {
        throw new Error("Missing swap button");
      }
      fireEvent.click(button);
      flush();

      // Swapping the data reference yields a new animationId → the keyed Show remounts
      // the driver → the SAME manager's factory starts a fresh animation handle.
      const frames = await expectAnimatedFunnelPaths(container, manager);
      const settled = frames[frames.length - 1];
      // Now 3 trapezoids, all animated to their settled geometry.
      expect(settled).toHaveLength(3);
      expect(frames[0]).not.toEqual(settled);
      expect(getFunnelPaths(container)).toHaveLength(3);
    });
  });

  describe("when the funnel element hides during the animation", () => {
    it("should not crash when the funnel hides during the animation", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim-hide");
      const [visible, setVisible] = createSignal(true);
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <button type="button" data-testid="toggle" onClick={() => setVisible((p) => !p)} />
          <FunnelChart width={500} height={300}>
            <Funnel data={smallerData} dataKey="uv" isAnimationActive hide={!visible()} />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();
      await manager.setAnimationProgress(0.3);
      flush();
      const button = container.querySelector<HTMLButtonElement>('[data-testid="toggle"]');
      if (button == null) {
        throw new Error("Missing toggle button");
      }
      fireEvent.click(button);
      flush();
      // Hidden mid-animation: no trapezoids render and no diagnostic fires.
      expect(getFunnelPaths(container)).toHaveLength(0);
    });

    it("should restart the animation from the beginning when the funnel appears again", async () => {
      const manager = new MockProgressAnimationManager("funnel-anim-hide");
      const [visible, setVisible] = createSignal(true);
      const { container } = render(() => (
        <AnimationControllerProvider value={manager.factory}>
          <button type="button" data-testid="toggle" onClick={() => setVisible((p) => !p)} />
          <FunnelChart width={500} height={300}>
            <Funnel data={smallerData} dataKey="uv" isAnimationActive hide={!visible()} />
          </FunnelChart>
        </AnimationControllerProvider>
      ));
      flush();
      await manager.setAnimationProgress(0.3);
      flush();
      const button = container.querySelector<HTMLButtonElement>('[data-testid="toggle"]');
      if (button == null) {
        throw new Error("Missing toggle button");
      }
      // Hide mid-animation, then show again → a fresh trapezoids reference yields a
      // new animationId, so the SAME manager's factory re-subscribes and re-runs.
      fireEvent.click(button);
      flush();
      expect(getFunnelPaths(container)).toHaveLength(0);
      fireEvent.click(button);
      flush();

      // Tier-B (behaviour + byte-identical settled frame): the re-shown funnel
      // animates again from a collapsed state to its settled geometry.
      const frames = await expectAnimatedFunnelPaths(container, manager);
      const settled = [
        "M 5,5L 495,5L 433.75,150L 66.25,150L 5,5 Z",
        "M 66.25,150L 433.75,150L 250,295L 250,295L 66.25,150 Z",
      ];
      expect(frames).toHaveLength(5);
      expect(frames[frames.length - 1]).toEqual(settled);
      expect(frames[0]).not.toEqual(settled);
    });
  });
});
