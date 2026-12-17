// Ported from recharts 3.8.1 test/state/throttling.spec.ts (commit 7a23854).
// Adapted: Redux dispatch → store.actions + dispatchMouseMove / dispatchKeyDown /
// dispatchExternalEvent; React act() → Solid flush().
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flush } from "solid-js";
import { fireEvent } from "@solidjs/testing-library";
import type { HTMLMousePointer } from "../../src/util/types";
import { createRechartsStore } from "../../src/state/store";
import { dispatchMouseLeaveChart, dispatchMouseMove } from "../../src/state/mouseEventsMiddleware";
import { dispatchTouchMove } from "../../src/state/touchEventsMiddleware";
import { dispatchKeyDown } from "../../src/state/keyboardEventsMiddleware";
import { dispatchExternalEvent } from "../../src/state/externalEventsMiddleware";
import { getMockDomRect } from "../helper/mockGetBoundingClientRect";

function createMockMousePointer(x: number, y: number): HTMLMousePointer {
  return {
    clientX: x,
    clientY: y,
    currentTarget: {
      getBoundingClientRect: () => getMockDomRect({ width: 500, height: 300 }),
      offsetWidth: 500,
      offsetHeight: 300,
    },
  };
}

const mockMouseMoveEvent = { type: "mousemove", currentTarget: null };

describe("Throttling Middleware", () => {
  let store: ReturnType<typeof createRechartsStore>;

  beforeEach(() => {
    store = createRechartsStore();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
    });
  });

  describe("mouseMoveMiddleware", () => {
    it("should use RAF by default", () => {
      store.actions.eventSettings.setEventSettings({
        throttleDelay: "raf",
        throttledEvents: "all",
      });
      flush();
      const move1 = createMockMousePointer(50, 50);

      dispatchMouseMove(store, move1);
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.runAllTimers();
      expect(vi.getTimerCount()).toBe(0);
    });

    it("should use setTimeout when throttleDelay is a number", () => {
      store.actions.eventSettings.setEventSettings({ throttleDelay: 100, throttledEvents: "all" });
      flush();
      const move1 = createMockMousePointer(50, 50);

      dispatchMouseMove(store, move1);
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.advanceTimersByTime(50);
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.advanceTimersByTime(50);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("should run synchronously when throttledEvents does not include mousemove", () => {
      store.actions.eventSettings.setEventSettings({
        throttleDelay: "raf",
        throttledEvents: ["click"],
      });
      flush();
      const move1 = createMockMousePointer(50, 50);

      dispatchMouseMove(store, move1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("should run synchronously when throttledEvents is empty", () => {
      store.actions.eventSettings.setEventSettings({ throttleDelay: "raf", throttledEvents: [] });
      flush();
      const move1 = createMockMousePointer(50, 50);

      dispatchMouseMove(store, move1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("should throttle mousemove events (not debounce) when throttleDelay is a number", () => {
      store.actions.eventSettings.setEventSettings({ throttleDelay: 100, throttledEvents: "all" });
      flush();
      const move1 = createMockMousePointer(50, 50);
      const move2 = createMockMousePointer(60, 60);

      dispatchMouseMove(store, move1);
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.advanceTimersByTime(50);
      dispatchMouseMove(store, move2);
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.advanceTimersByTime(60);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("keyboardEventsMiddleware", () => {
    it("should throttle keydown events (not debounce) when throttleDelay is a number", () => {
      store.actions.eventSettings.setEventSettings({ throttleDelay: 100, throttledEvents: "all" });
      flush();

      dispatchKeyDown(store, "ArrowRight");
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.advanceTimersByTime(50);
      dispatchKeyDown(store, "ArrowRight");
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.advanceTimersByTime(60);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("externalEventsMiddleware", () => {
    const mockHandler = vi.fn();
    const mockEvent = {
      type: "click",
      currentTarget: document.createElement("div"),
    };

    beforeEach(() => {
      mockHandler.mockClear();
    });

    it("should execute first event immediately (leading edge) when throttleDelay is a number", () => {
      store.actions.eventSettings.setEventSettings({ throttleDelay: 100, throttledEvents: "all" });
      flush();

      dispatchExternalEvent(store, {
        reactEvent: mockEvent,
        handler: mockHandler,
      });

      expect(mockHandler).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(1);

      flush();
      vi.runAllTimers();
      expect(vi.getTimerCount()).toBe(0);
    });

    it("should throttle click event (leading + trailing) when configured", () => {
      store.actions.eventSettings.setEventSettings({ throttleDelay: 100, throttledEvents: "all" });
      flush();

      dispatchExternalEvent(store, {
        reactEvent: mockEvent,
        handler: mockHandler,
      });
      expect(mockHandler).toHaveBeenCalledTimes(1);

      dispatchExternalEvent(store, {
        reactEvent: mockEvent,
        handler: mockHandler,
      });
      expect(mockHandler).toHaveBeenCalledTimes(1);

      flush();
      vi.advanceTimersByTime(110);
      expect(mockHandler).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("should NOT throttle click event when not in allowlist", () => {
      store.actions.eventSettings.setEventSettings({
        throttleDelay: 100,
        throttledEvents: ["mousemove"],
      });
      flush();

      dispatchExternalEvent(store, {
        reactEvent: mockEvent,
        handler: mockHandler,
      });

      expect(vi.getTimerCount()).toBe(0);
      expect(mockHandler).toHaveBeenCalled();
    });
  });

  describe("when there are multiple charts on the same page", () => {
    let otherStore: ReturnType<typeof createRechartsStore>;

    beforeEach(() => {
      otherStore = createRechartsStore();
    });

    function throttleBothCharts(): void {
      store.actions.eventSettings.setEventSettings({ throttleDelay: 100, throttledEvents: "all" });
      otherStore.actions.eventSettings.setEventSettings({
        throttleDelay: 100,
        throttledEvents: "all",
      });
      flush();
    }

    it("should not cancel the pending mousemove frame of another chart", () => {
      dispatchMouseMove(store, createMockMousePointer(50, 50));
      dispatchMouseMove(otherStore, createMockMousePointer(60, 60));

      // One pending frame per chart
      expect(vi.getTimerCount()).toBe(2);
    });

    it("should not skip the mousemove timeout of another chart when throttleDelay is a number", () => {
      throttleBothCharts();

      dispatchMouseMove(store, createMockMousePointer(50, 50));
      dispatchMouseMove(otherStore, createMockMousePointer(60, 60));

      // One pending timeout per chart
      expect(vi.getTimerCount()).toBe(2);
    });

    it("should not cancel the pending mousemove of another chart when the mouse leaves one chart", () => {
      dispatchMouseMove(store, createMockMousePointer(50, 50));
      expect(vi.getTimerCount()).toBe(1);

      dispatchMouseLeaveChart(otherStore);

      expect(vi.getTimerCount()).toBe(1);
    });

    it("should call the leading edge external event handler of every chart", () => {
      throttleBothCharts();
      const handler = vi.fn();
      const otherHandler = vi.fn();

      dispatchExternalEvent(store, { reactEvent: mockMouseMoveEvent, handler });
      dispatchExternalEvent(otherStore, { reactEvent: mockMouseMoveEvent, handler: otherHandler });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(otherHandler).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(100);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(otherHandler).toHaveBeenCalledTimes(1);
    });

    it("should call each external event handler with the state of its own chart", () => {
      throttleBothCharts();
      store.actions.tooltip.setMouseOverAxisIndex({
        activeIndex: "1",
        activeDataKey: undefined,
        activeCoordinate: { x: 10, y: 20 },
      });
      flush();
      const handler = vi.fn();
      const otherHandler = vi.fn();

      dispatchExternalEvent(store, { reactEvent: mockMouseMoveEvent, handler });
      dispatchExternalEvent(otherStore, { reactEvent: mockMouseMoveEvent, handler: otherHandler });
      vi.advanceTimersByTime(100);

      expect(handler).toHaveBeenCalledWith(
        expect.objectContaining({ isTooltipActive: true }),
        expect.anything(),
      );
      expect(otherHandler).toHaveBeenCalledTimes(1);
      expect(otherHandler).toHaveBeenCalledWith(
        expect.objectContaining({ isTooltipActive: false }),
        expect.anything(),
      );
    });

    it("should not cancel the pending touchmove frame of another chart", () => {
      const element = document.createElement("div");
      element.addEventListener("touchmove", (event) => {
        const { touches } = event;
        dispatchTouchMove(store, { touches, currentTarget: element });
        dispatchTouchMove(otherStore, { touches, currentTarget: element });
      });

      fireEvent.touchMove(element, { touches: [{ clientX: 50, clientY: 50 }] });

      // One pending frame per chart
      expect(vi.getTimerCount()).toBe(2);
    });
  });
});
