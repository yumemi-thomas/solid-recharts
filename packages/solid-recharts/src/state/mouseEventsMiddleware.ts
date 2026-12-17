// Ported from recharts 3.8.1 src/state/mouseEventsMiddleware.ts (commit 7a23854).
//
// Solid rewrite: redux listener middleware → `dispatchMouseMove(store, pointer)`.
// Throttling via eventSettings matches reference (raf / ms / allowlist).
import { getRelativeCoordinate } from "../util/getRelativeCoordinate";
import type { HTMLMousePointer, RelativePointer } from "../util/types";
import { selectActivePropsFromChartPointer } from "./selectors/tooltipSelectors";
import { selectTooltipEventType } from "./selectors/selectTooltipEventType";
import type { RechartsStore } from "./store";
import { isEventThrottled } from "./isEventThrottled";
import { createPerStoreState } from "./perStore";

/*
 * This single rafId is safe because:
 * 1. Each chart has its own store, and this state is kept per store
 * 2. mouseMove only fires from one DOM element (the chart wrapper)
 * 3. Rapid mousemove events from the same element SHOULD throttle — we only care about the latest position
 */
type MouseMoveState = {
  rafId: number | null;
  timeoutId: ReturnType<typeof setTimeout> | null;
  latestChartPointer: RelativePointer | null;
};

const getMouseMoveState = createPerStoreState<MouseMoveState>(() => ({
  rafId: null,
  timeoutId: null,
  latestChartPointer: null,
}));

/**
 * Hides the tooltip, and drops a mousemove that is still waiting for its frame or timeout: running it
 * after the mouse has left the chart would show the tooltip again.
 */
export function dispatchMouseLeaveChart(store: RechartsStore): void {
  const pending = getMouseMoveState(store);
  if (pending.rafId !== null) {
    cancelAnimationFrame(pending.rafId);
    pending.rafId = null;
  }
  if (pending.timeoutId !== null) {
    clearTimeout(pending.timeoutId);
    pending.timeoutId = null;
  }
  pending.latestChartPointer = null;
  store.actions.tooltip.mouseLeaveChart();
}

export function dispatchMouseClick(store: RechartsStore, mousePointer: HTMLMousePointer): void {
  const activeProps = selectActivePropsFromChartPointer(
    store.state,
    getRelativeCoordinate(mousePointer),
  );
  if (activeProps?.activeIndex != null) {
    store.actions.tooltip.setMouseClickAxisIndex({
      activeIndex: activeProps.activeIndex,
      activeDataKey: undefined,
      activeCoordinate: activeProps.activeCoordinate,
    });
  }
}

export function dispatchMouseMove(store: RechartsStore, mousePointer: HTMLMousePointer): void {
  const pending = getMouseMoveState(store);
  const state = store.state;
  const { throttleDelay, throttledEvents } = state.eventSettings;
  const isThrottled = isEventThrottled(throttledEvents, "mousemove");

  if (pending.rafId !== null) {
    cancelAnimationFrame(pending.rafId);
    pending.rafId = null;
  }
  if (pending.timeoutId !== null && (typeof throttleDelay !== "number" || !isThrottled)) {
    clearTimeout(pending.timeoutId);
    pending.timeoutId = null;
  }

  pending.latestChartPointer = getRelativeCoordinate(mousePointer);

  const callback = (): void => {
    const currentState = store.state;
    const tooltipEventType = selectTooltipEventType(
      currentState,
      currentState.tooltip.settings.shared,
    );
    if (!pending.latestChartPointer) {
      pending.rafId = null;
      pending.timeoutId = null;
      return;
    }

    if (tooltipEventType === "axis") {
      const activeProps = selectActivePropsFromChartPointer(
        currentState,
        pending.latestChartPointer,
      );
      if (activeProps?.activeIndex != null) {
        store.actions.tooltip.setMouseOverAxisIndex({
          activeIndex: activeProps.activeIndex,
          activeDataKey: undefined,
          activeCoordinate: activeProps.activeCoordinate,
        });
      } else {
        dispatchMouseLeaveChart(store);
      }
    }
    pending.rafId = null;
    pending.timeoutId = null;
  };

  if (!isThrottled) {
    callback();
    return;
  }

  if (throttleDelay === "raf") {
    pending.rafId = requestAnimationFrame(callback);
  } else if (typeof throttleDelay === "number") {
    if (pending.timeoutId === null) {
      pending.timeoutId = setTimeout(callback, throttleDelay);
    }
  }
}
