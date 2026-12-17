// Solid-recharts spec: Treemap node enter animation. recharts slides each node in
// from the left via a CSS `transform` transition; the upstream spec just sets
// `isAnimationActive={false}` for static geometry, so here we lock the two states:
// settled (no transition) when off, and a transition present when animating.
import { describe, expect, it, vi } from "vitest";
import { flush } from "solid-js";
import { Treemap } from "../../src";
import { exampleTreemapData } from "../_data";
import { render } from "@solidjs/testing-library";

/** The layer of a tile that the animation moves. The nested tiles are not inside it. */
function tileLayers(container: Element): Element[] {
  return Array.from(
    container.querySelectorAll(".recharts-treemap-depth-1 > .recharts-layer:first-child"),
  );
}

describe("Treemap animation", () => {
  it("renders settled, transition-free nodes when isAnimationActive={false}", () => {
    const { container } = render(() => (
      <Treemap width={800} height={400} data={exampleTreemapData} isAnimationActive={false} />
    ));
    flush();
    const layers = tileLayers(container);
    expect(layers.length).toBeGreaterThan(0);
    layers.forEach((l) => {
      const style = l.getAttribute("style") ?? "";
      // Settled at the identity transform, no transition.
      expect(style).toContain("translate(0px)");
      expect(style).not.toContain("transition");
    });
    // Geometry is unaffected by the animation wrapper.
    expect(container.querySelectorAll(".recharts-rectangle").length).toBeGreaterThan(0);
  });

  it("accepts the animation props and still renders every node when animating", () => {
    const { container } = render(() => (
      <Treemap
        width={800}
        height={400}
        data={exampleTreemapData}
        isAnimationActive
        animationBegin={0}
        animationDuration={1500}
        animationEasing="linear"
      />
    ));
    flush();
    // Same node set renders (the animation wrapper carries a transform style).
    expect(tileLayers(container).length).toBeGreaterThan(0);
    tileLayers(container).forEach((l) => {
      expect(l.getAttribute("style") ?? "").toContain("transform");
    });
  });

  it("moves the same elements from the left to their place", () => {
    const onAnimationStart = vi.fn();
    const onAnimationEnd = vi.fn();
    const { container } = render(() => (
      <Treemap
        width={800}
        height={400}
        data={exampleTreemapData}
        isAnimationActive
        animationDuration={500}
        onAnimationStart={onAnimationStart}
        onAnimationEnd={onAnimationEnd}
      />
    ));
    flush();
    const layers = tileLayers(container);
    const tile = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    expect(layers[0]?.getAttribute("style")).toMatch(/translate\(-\d+px/);
    expect(onAnimationStart).toHaveBeenCalled();
    expect(onAnimationEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    flush();

    // The browser can only run the transition on an element that stays mounted.
    expect(tileLayers(container)).toEqual(layers);
    expect(container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle")).toBe(tile);
    expect(layers[0]?.getAttribute("style")).toContain("translate(0px)");
    expect(layers[0]?.getAttribute("style")).toContain("transition");
    expect(onAnimationEnd).toHaveBeenCalled();
  });
});
