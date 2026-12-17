// Ported from recharts 3.11.3 src/state/zoomSettingsSlice.ts. Solid store instead of a redux slice.
import { createStore } from "solid-js";
import { ZoomLimits } from "../util/zoom/zoomActions";
import { ZoomAxis } from "../util/zoom/ZoomOptions";

/**
 * Chart-level zoom configuration shared across zoom consumers.
 *
 * The geometric state (the viewport itself) lives in the `zoom` slice; this one holds the
 * configuration registered by the chart's zoom setup (`<ZoomAndPan />` or the `zoom` prop), so
 * window editors that come with their own defaults - Brush zoom mode, Minimap - can fall back to
 * the chart-wide `minZoom`/`maxZoom` instead of silently using different limits.
 */
export type ZoomSettingsState = {
  limits: ZoomLimits | null;
  axis: ZoomAxis | null;
};

export const initialZoomSettingsState: ZoomSettingsState = {
  limits: null,
  axis: null,
};

export interface ZoomSettingsActions {
  setZoomLimits(payload: ZoomLimits | null): void;
  setZoomAxis(payload: ZoomAxis | null): void;
}

export interface ZoomSettingsSlice {
  readonly state: ZoomSettingsState;
  readonly actions: ZoomSettingsActions;
}

export function createZoomSettingsSlice(
  initialState: ZoomSettingsState = initialZoomSettingsState,
): ZoomSettingsSlice {
  const [state, setState] = createStore<ZoomSettingsState>({ ...initialState }, { shallow: true });

  const actions: ZoomSettingsActions = {
    setZoomLimits(next) {
      setState((s) => {
        if (s.limits?.minZoom === next?.minZoom && s.limits?.maxZoom === next?.maxZoom) {
          return;
        }
        s.limits = next;
      });
    },
    setZoomAxis(next) {
      setState((s) => {
        s.axis = next;
      });
    },
  };

  return { state, actions };
}
