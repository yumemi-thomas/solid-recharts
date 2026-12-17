// Ported from recharts 3.11.3 test/state/zoomSettingsSlice.spec.ts. The reducer becomes the slice's actions.
import { flush } from "solid-js";
import { beforeEach, describe, it, expect } from "vitest";
import {
  createZoomSettingsSlice,
  ZoomSettingsSlice,
  ZoomSettingsState,
} from "../../src/state/zoomSettingsSlice";
import { ZoomAxis } from "../../src/util/zoom/ZoomOptions";

const initialState: ZoomSettingsState = {
  limits: null,
  axis: null,
};

describe("zoomSettingsSlice", () => {
  let state: ZoomSettingsSlice["state"];
  let actions: ZoomSettingsSlice["actions"];

  beforeEach(() => {
    ({ state, actions } = createZoomSettingsSlice());
  });

  it("starts without shared zoom settings", () => {
    expect(state).toEqual(initialState);
  });

  describe("setZoomLimits", () => {
    it("updates the shared zoom limits", () => {
      const firstLimits = { minZoom: 1, maxZoom: 25 };
      const nextLimits = { minZoom: 2, maxZoom: 10 };

      actions.setZoomLimits(firstLimits);
      flush();
      expect(state.limits).toEqual(firstLimits);

      actions.setZoomLimits(nextLimits);
      flush();
      expect(state.limits).toEqual(nextLimits);
    });

    it("clears the shared zoom limits", () => {
      actions.setZoomLimits({ minZoom: 1, maxZoom: 25 });
      flush();

      actions.setZoomLimits(null);
      flush();
      expect(state).toEqual(initialState);
    });

    it("does not change state for redundant limits", () => {
      const limits = { minZoom: 1, maxZoom: 25 };
      actions.setZoomLimits(limits);
      flush();

      const before = state.limits;
      actions.setZoomLimits({ ...limits });
      flush();

      expect(state.limits).toBe(before);
    });
  });

  describe("setZoomAxis", () => {
    it("updates the shared zoom axis", () => {
      const axes: ZoomAxis[] = ["x", "y", "xy"];

      axes.forEach((axis) => {
        actions.setZoomAxis(axis);
        flush();
        expect(state.axis).toBe(axis);
      });
    });

    it("clears the shared zoom axis", () => {
      actions.setZoomAxis("xy");
      flush();

      actions.setZoomAxis(null);
      flush();
      expect(state).toEqual(initialState);
    });
  });
});
