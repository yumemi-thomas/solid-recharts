// Ported from recharts 3.11.3 src/state/touchEventsMiddleware.ts (commit b345105).
//
// Solid rewrite: redux listener middleware -> `dispatchTouchMove(store, touchEvent)`.
import { getRelativeCoordinate } from "../util/getRelativeCoordinate";
import { createEventProxy } from "../util/createEventProxy";
import {
  DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME,
  DATA_ITEM_INDEX_ATTRIBUTE_NAME,
} from "../util/Constants";
import type { RelativePointer } from "../util/types";
import {
  selectActivePropsFromChartPointer,
  selectAllGraphicalItemsSettings,
} from "./selectors/tooltipSelectors";
import { selectTooltipEventType } from "./selectors/selectTooltipEventType";
import { selectTooltipCoordinate } from "./selectors/touchSelectors";
import { isEventThrottled } from "./isEventThrottled";
import { createPerStoreState } from "./perStore";
import type { RechartsStore } from "./store";

type ChartTouchEvent = Pick<TouchEvent, "touches"> & { readonly currentTarget: HTMLElement };

type TouchMoveState = {
  rafId: number | null;
  timeoutId: ReturnType<typeof setTimeout> | null;
  latestChartPointers: ReadonlyArray<RelativePointer> | null;
  latestTouchEvent: ChartTouchEvent | null;
};

const getTouchMoveState = createPerStoreState<TouchMoveState>(() => ({
  rafId: null,
  timeoutId: null,
  latestChartPointers: null,
  latestTouchEvent: null,
}));

function showTooltipOfAxis(store: RechartsStore, pointer: RelativePointer | undefined): void {
  if (pointer == null) {
    return;
  }
  const activeProps = selectActivePropsFromChartPointer(store.state, pointer);
  if (activeProps?.activeIndex != null) {
    store.actions.tooltip.setMouseOverAxisIndex({
      activeIndex: activeProps.activeIndex,
      activeDataKey: undefined,
      activeCoordinate: activeProps.activeCoordinate,
    });
  }
}

/**
 * Touch events only give us a point, and unlike mouse events they keep firing on the element where
 * the touch started. So we need to look up which graphical item is under the finger.
 */
function showTooltipOfItem(store: RechartsStore, touch: Touch | undefined): void {
  if (document.elementFromPoint == null || touch == null) {
    return;
  }
  const target = document.elementFromPoint(touch.clientX, touch.clientY);
  if (!target || !target.getAttribute) {
    return;
  }
  const itemIndex = target.getAttribute(DATA_ITEM_INDEX_ATTRIBUTE_NAME);
  const graphicalItemId =
    target.getAttribute(DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME) ?? undefined;
  const settings = selectAllGraphicalItemsSettings(store.state).find(
    (item) => item.id === graphicalItemId,
  );
  if (itemIndex == null || settings == null || graphicalItemId == null) {
    return;
  }
  store.actions.tooltip.setActiveMouseOverItemIndex({
    activeDataKey: settings.dataKey,
    activeIndex: itemIndex,
    activeCoordinate: selectTooltipCoordinate(store.state, itemIndex, graphicalItemId),
    activeGraphicalItemId: graphicalItemId,
  });
}

export function dispatchTouchMove(store: RechartsStore, touchEvent: ChartTouchEvent): void {
  if (touchEvent.touches == null || touchEvent.touches.length === 0) {
    return;
  }

  const pending = getTouchMoveState(store);
  pending.latestTouchEvent = createEventProxy(touchEvent);

  const { throttleDelay, throttledEvents } = store.state.eventSettings;
  const isThrottled = isEventThrottled(throttledEvents, "touchmove");

  if (pending.rafId !== null) {
    cancelAnimationFrame(pending.rafId);
    pending.rafId = null;
  }
  if (pending.timeoutId !== null && (typeof throttleDelay !== "number" || !isThrottled)) {
    clearTimeout(pending.timeoutId);
    pending.timeoutId = null;
  }

  pending.latestChartPointers = Array.from(touchEvent.touches).map((touch) =>
    getRelativeCoordinate({
      clientX: touch.clientX,
      clientY: touch.clientY,
      currentTarget: touchEvent.currentTarget,
    }),
  );

  const callback = (): void => {
    try {
      if (pending.latestTouchEvent == null) {
        return;
      }
      const tooltipEventType = selectTooltipEventType(
        store.state,
        store.state.tooltip.settings.shared,
      );
      if (tooltipEventType === "axis") {
        showTooltipOfAxis(store, pending.latestChartPointers?.[0]);
      } else if (tooltipEventType === "item") {
        showTooltipOfItem(store, pending.latestTouchEvent.touches[0]);
      }
    } finally {
      pending.rafId = null;
      pending.timeoutId = null;
    }
  };

  if (!isThrottled) {
    callback();
    return;
  }

  if (throttleDelay === "raf") {
    pending.rafId = requestAnimationFrame(callback);
  } else if (typeof throttleDelay === "number" && pending.timeoutId === null) {
    callback();
    pending.latestTouchEvent = null;

    pending.timeoutId = setTimeout(() => {
      if (pending.latestTouchEvent) {
        callback();
      } else {
        pending.timeoutId = null;
        pending.rafId = null;
      }
    }, throttleDelay);
  }
}
