// Ported from recharts 3.11.3 test/animation/CompositeAnimationManager.ts.
// Upstream wraps every step in React's `act`; here each step ends with `flush()`.
import { flush } from "solid-js";
import type { AnimationController } from "../../src";
import { inSequence } from "../helper/inSequence";
import {
  MockControllerAnimationManager,
  type MockAnimationManager,
} from "./mockControllerAnimationManager";

/** Like MockControllerAnimationManager, but drives all running animations of a chart at once. */
export class CompositeAnimationManager implements MockAnimationManager {
  private readonly animationManagers = new Map<string, MockControllerAnimationManager>();

  readonly factory: AnimationController = (_timeoutController, animationHandle, listener) => {
    const animationId = animationHandle.getAnimationId();
    const onStop = (): void => {
      this.animationManagers.delete(animationId);
    };
    const manager = new MockControllerAnimationManager(animationId, onStop);
    manager.start(animationHandle, listener);
    this.animationManagers.set(animationId, manager);
    return () => {
      onStop();
      manager.stop();
    };
  };

  setAnimationProgress(percent: number): Promise<void> {
    return this.forEachAnimating((manager) => manager.setAnimationProgress(percent));
  }

  completeAnimation(): Promise<void> {
    return this.forEachAnimating(async (manager) => {
      // The final frame and the end of the animation are two separate renders.
      await manager.setAnimationProgress(1);
      flush();
      await manager.completeAnimation();
    });
  }

  finishAnimationInOneFrame(): Promise<void> {
    return this.forEachAnimating((manager) => manager.finishAnimationInOneFrame());
  }

  isAnimating(): boolean {
    return this.getAnimatingManagers().length > 0;
  }

  private getAnimatingManagers(): ReadonlyArray<MockControllerAnimationManager> {
    return Array.from(this.animationManagers.values()).filter((manager) => manager.isAnimating());
  }

  private async forEachAnimating(
    step: (manager: MockControllerAnimationManager) => Promise<void>,
  ): Promise<void> {
    const managers = this.getAnimatingManagers();
    if (managers.length === 0) {
      throw new Error("No active animation managers available");
    }
    await inSequence(managers, async (manager) => {
      await step(manager);
      flush();
    });
  }
}
