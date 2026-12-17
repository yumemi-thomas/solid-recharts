// Ported from recharts 3.11.3 test/state/selectors/zoomSelectors.spec.ts.
import { flush } from "solid-js";
import { describe, it, expect } from "vitest";
import { createRechartsStore } from "../../../src/state/store";
import {
  selectAxisViewport,
  selectIsZoomed,
  selectSharedZoomAxis,
  selectSharedZoomLimits,
  selectZoom,
} from "../../../src/state/selectors/zoomSelectors";
import { FULL_VIEWPORT } from "../../../src/util/zoom/viewport";

describe("zoom selectors", () => {
  it("selectZoom returns the full viewport by default", () => {
    const store = createRechartsStore();
    expect(selectZoom(store.state)).toEqual({ x: FULL_VIEWPORT, y: FULL_VIEWPORT });
  });

  it("selectAxisViewport returns the viewport for a single dimension", () => {
    const store = createRechartsStore();
    store.actions.zoom.setAxisViewport({
      dimension: "x",
      viewport: { startRatio: 0.2, endRatio: 0.6 },
    });
    flush();
    expect(selectAxisViewport(store.state, "x")).toEqual({ startRatio: 0.2, endRatio: 0.6 });
    expect(selectAxisViewport(store.state, "y")).toEqual(FULL_VIEWPORT);
  });

  it("selectSharedZoomLimits returns the chart-level zoom limits", () => {
    const store = createRechartsStore();
    const limits = { minZoom: 2, maxZoom: 10 };

    expect(selectSharedZoomLimits(store.state)).toBeNull();

    store.actions.zoomSettings.setZoomLimits(limits);
    flush();

    expect(selectSharedZoomLimits(store.state)).toEqual(limits);
  });

  it("selectSharedZoomAxis returns the chart-level zoom axis", () => {
    const store = createRechartsStore();

    expect(selectSharedZoomAxis(store.state)).toBeNull();

    store.actions.zoomSettings.setZoomAxis("x");
    flush();

    expect(selectSharedZoomAxis(store.state)).toBe("x");
  });

  describe("selectIsZoomed", () => {
    it("is false when fully zoomed out", () => {
      const store = createRechartsStore();
      expect(selectIsZoomed(store.state)).toBe(false);
    });

    it("is true when the x dimension is zoomed", () => {
      const store = createRechartsStore();
      store.actions.zoom.setAxisViewport({
        dimension: "x",
        viewport: { startRatio: 0.2, endRatio: 0.6 },
      });
      flush();
      expect(selectIsZoomed(store.state)).toBe(true);
    });

    it("is true when the y dimension is zoomed", () => {
      const store = createRechartsStore();
      store.actions.zoom.setAxisViewport({
        dimension: "y",
        viewport: { startRatio: 0, endRatio: 0.5 },
      });
      flush();
      expect(selectIsZoomed(store.state)).toBe(true);
    });
  });
});
