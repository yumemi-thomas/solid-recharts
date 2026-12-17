// Ported from recharts 3.11.3 src/state/zoomSlice.ts. Solid store instead of a redux slice.
import { createStore } from "solid-js";
import { AxisViewport, clampViewport, FULL_VIEWPORT, viewportsEqual } from "../util/zoom/viewport";

/**
 * The two spatial dimensions a cartesian chart can be zoomed along.
 * `x` is shared by every horizontal axis, `y` by every vertical axis.
 */
export type ZoomDimension = "x" | "y";

/**
 * Live zoom/pan state for a cartesian chart, expressed as a normalized {@link AxisViewport}
 * per dimension. The default is the full viewport on both dimensions, i.e. no zoom.
 *
 * Holds only the geometric state. Configuration that comes from props (min/max scale, axis, ...)
 * lives in `zoomSettingsSlice` and in the zoom components.
 */
export type ZoomState = {
  x: AxisViewport;
  y: AxisViewport;
};

export const initialZoomState: ZoomState = {
  x: FULL_VIEWPORT,
  y: FULL_VIEWPORT,
};

export interface ZoomActions {
  /**
   * Replaces the viewport of a single dimension. The incoming viewport is normalized, so callers
   * never have to worry about producing an out-of-range or inverted window.
   */
  setAxisViewport(payload: { dimension: ZoomDimension; viewport: AxisViewport }): void;
  /** Replaces both viewports at once, e.g. when restoring a saved zoom or syncing from a brush. */
  setZoom(payload: ZoomState): void;
  /** Resets the chart back to the fully zoomed-out state. */
  resetZoom(): void;
}

export interface ZoomSlice {
  readonly state: ZoomState;
  readonly actions: ZoomActions;
}

export function createZoomSlice(initialState: ZoomState = initialZoomState): ZoomSlice {
  const [state, setState] = createStore<ZoomState>(
    { x: initialState.x, y: initialState.y },
    { shallow: true },
  );

  // A viewport is replaced as a whole and never mutated: FULL_VIEWPORT is shared by every chart.
  const replace = (draft: ZoomState, dimension: ZoomDimension, next: AxisViewport): void => {
    if (!viewportsEqual(draft[dimension], next)) {
      draft[dimension] = next;
    }
  };

  const actions: ZoomActions = {
    setAxisViewport({ dimension, viewport }) {
      setState((s) => {
        replace(s, dimension, clampViewport(viewport));
      });
    },
    setZoom({ x, y }) {
      setState((s) => {
        replace(s, "x", clampViewport(x));
        replace(s, "y", clampViewport(y));
      });
    },
    resetZoom() {
      setState((s) => {
        replace(s, "x", FULL_VIEWPORT);
        replace(s, "y", FULL_VIEWPORT);
      });
    },
  };

  return { state, actions };
}
