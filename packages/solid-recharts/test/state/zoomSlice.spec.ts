// Ported from recharts 3.11.3 test/state/zoomSlice.spec.ts. The reducer becomes the slice's actions,
// and `toBe(state)` becomes the identity of the viewports, which are replaced as a whole.
import { flush } from "solid-js";
import { beforeEach, describe, it, expect } from "vitest";
import { createZoomSlice, ZoomSlice, ZoomState } from "../../src/state/zoomSlice";
import { FULL_VIEWPORT, MIN_VIEWPORT_WIDTH, getViewportWidth } from "../../src/util/zoom/viewport";

const initialState: ZoomState = { x: FULL_VIEWPORT, y: FULL_VIEWPORT };

describe("zoomSlice", () => {
  let state: ZoomSlice["state"];
  let actions: ZoomSlice["actions"];

  beforeEach(() => {
    ({ state, actions } = createZoomSlice());
  });

  it("starts fully zoomed out", () => {
    expect(state).toEqual(initialState);
  });

  describe("setAxisViewport", () => {
    it("updates a single dimension and leaves the other untouched", () => {
      actions.setAxisViewport({ dimension: "x", viewport: { startRatio: 0.2, endRatio: 0.6 } });
      flush();
      expect(state.x).toEqual({ startRatio: 0.2, endRatio: 0.6 });
      expect(state.y).toEqual(FULL_VIEWPORT);
    });

    it("normalizes the incoming viewport", () => {
      actions.setAxisViewport({ dimension: "y", viewport: { startRatio: 0.9, endRatio: 0.1 } });
      flush();
      // reversed ratios get swapped
      expect(state.y).toEqual({ startRatio: 0.1, endRatio: 0.9 });
    });

    it("clamps an out-of-range viewport", () => {
      actions.setAxisViewport({ dimension: "x", viewport: { startRatio: -1, endRatio: 2 } });
      flush();
      expect(state.x).toEqual(FULL_VIEWPORT);
    });

    it("does not change state when a normalized viewport is set repeatedly", () => {
      const viewport = { startRatio: 0.9, endRatio: 0.1 };
      actions.setAxisViewport({ dimension: "x", viewport });
      flush();
      const { x, y } = state;
      actions.setAxisViewport({ dimension: "x", viewport });
      flush();

      expect(state.x).toBe(x);
      expect(state.y).toBe(y);
    });
  });

  describe("setZoom", () => {
    it("replaces both viewports", () => {
      actions.setZoom({
        x: { startRatio: 0.1, endRatio: 0.4 },
        y: { startRatio: 0.3, endRatio: 0.5 },
      });
      flush();
      expect(state).toEqual({
        x: { startRatio: 0.1, endRatio: 0.4 },
        y: { startRatio: 0.3, endRatio: 0.5 },
      });
    });

    it("normalizes both viewports", () => {
      actions.setZoom({
        x: { startRatio: 0.5, endRatio: 0.5 },
        y: { startRatio: 2, endRatio: -1 },
      });
      flush();
      expect(getViewportWidth(state.x)).toBeCloseTo(MIN_VIEWPORT_WIDTH);
      expect(state.y).toEqual(FULL_VIEWPORT);
    });

    it("does not change state when normalized viewports are set repeatedly", () => {
      const viewports = {
        x: { startRatio: 0.9, endRatio: 0.1 },
        y: { startRatio: -1, endRatio: 2 },
      };
      actions.setZoom(viewports);
      flush();
      const { x, y } = state;
      actions.setZoom(viewports);
      flush();

      expect(state.x).toBe(x);
      expect(state.y).toBe(y);
    });
  });

  describe("resetZoom", () => {
    it("restores the full viewport", () => {
      actions.setZoom({
        x: { startRatio: 0.1, endRatio: 0.4 },
        y: { startRatio: 0.3, endRatio: 0.5 },
      });
      flush();
      actions.resetZoom();
      flush();
      expect(state).toEqual(initialState);
    });

    it("does not change state when already at the full viewport", () => {
      const { x, y } = state;
      actions.resetZoom();
      flush();
      expect(state.x).toBe(x);
      expect(state.y).toBe(y);
    });
  });
});
