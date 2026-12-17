// Ported from recharts 3.8.1 test/animation/mockTimeoutController.ts (commit 7a23854).
// Adapted to remove the @testing-library/react `act` dependency — in this
// repo there is no React; the callbacks contain no Solid reactive primitives
// so a direct synchronous call is equivalent.

import {
  CallbackType,
  CancelableTimeout,
  TimeoutController,
} from "../../src/animation/timeoutController";

/**
 * Mock implementation of TimeoutController for testing purposes.
 * This does not use requestAnimationFrame and allows for manual control of timeouts.
 */
type MockTimeoutControllerConfig = {
  /**
   * The mock controller will never allow more than this number of timeouts at once.
   */
  timeoutLimit?: number;
};

export class MockTimeoutController implements TimeoutController {
  private timeouts: Array<{ callback: CallbackType; delay: number | undefined }> = [];

  private cancelledFramesCount = 0;

  private readonly config: MockTimeoutControllerConfig;

  constructor(config: MockTimeoutControllerConfig = {}) {
    this.config = config;
  }

  setTimeout(callback: CallbackType, delay?: number): CancelableTimeout {
    /*
     * We store a COPY of the callback instead of the callback itself, so that consumers
     * which track cancellations by identity (like the real
     * RequestAnimationFrameTimeoutController, which tracks requestIds) are exercised
     * correctly rather than passing by accident.
     */
    const copy: CallbackType = (now: number) => callback(now);
    if (this.config.timeoutLimit != null && this.timeouts.length >= this.config.timeoutLimit) {
      throw new Error(
        `Timeout queue has size ${this.timeouts.length} which is more than the allowed ${this.config.timeoutLimit}`,
      );
    }

    this.timeouts.push({ callback: copy, delay });

    // Return a cancelable timeout function
    return () => {
      this.removeTimeout(copy);
      this.cancelledFramesCount++;
    };
  }

  /**
   * Manually triggers the next timeout callback, as defined by the registration order,
   * not the order of the delay.
   * This (poorly) simulates the passage of time without using requestAnimationFrame.
   * If there are no timeouts registered, it throws an error.
   * If there are multiple timeouts, it triggers the first one in the queue.
   * @param now - The current time in milliseconds.
   * @returns undefined
   */
  async triggerNextTimeout(now: number): Promise<void> {
    const next = this.timeouts.shift();

    if (next == null) {
      return;
    }

    const { callback } = next;
    await Promise.resolve(); // Simulate async behavior
    // Remove the timeout before executing the callback, because the callback may queue itself again
    this.removeTimeout(callback);
    callback(now);
  }

  /** Like {@link triggerNextTimeout}, but runs the callback before it returns. */
  triggerNextTimeoutSync(now: number): void {
    const next = this.timeouts.shift();
    if (next == null) {
      return;
    }
    const { callback } = next;
    this.removeTimeout(callback);
    callback(now);
  }

  /**
   * Flushes all registered timeouts by triggering them in the order they were registered.
   * This simulates the passage of time until all timeouts are executed.
   * @param tickSize - The size of each tick in milliseconds. Defaults to 1000ms.
   * @returns A promise that resolves when all timeouts have been triggered.
   */
  async flushAllTimeouts(tickSize: number = 1000): Promise<void> {
    // A timeout can register further ones, so the number of steps is not known up
    // front: each step decides whether there is another.
    const flushFrom = async (time: number): Promise<void> => {
      if (this.timeouts.length === 0) {
        return;
      }
      await this.triggerNextTimeout(tickSize * time);
      await flushFrom(time + 1);
    };
    await flushFrom(0);
  }

  clear() {
    this.timeouts = [];
    this.cancelledFramesCount = 0;
  }

  private removeTimeout(callback: CallbackType) {
    this.timeouts = this.timeouts.filter((t) => t.callback !== callback);
  }

  getCallbacksCount() {
    return this.timeouts.length;
  }

  getTimeouts() {
    return this.timeouts.map((t) => t.delay);
  }

  getCancelledFramesCount() {
    return this.cancelledFramesCount;
  }
}
