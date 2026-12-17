// Counterpart of recharts 3.11.3 test/helper/createSelectorTestCase.tsx for the specs
// that drive animations: the chart gets a CompositeAnimationManager, and `rerender`
// swaps the whole component.
import { createSignal, flush } from "solid-js";
import { Dynamic, type JSX } from "@solidjs/web";
import { cleanup, render } from "@solidjs/testing-library";
import { expect, vi } from "vitest";
import { AnimationControllerProvider } from "../../src";
import { CompositeAnimationManager } from "../animation/compositeAnimationManager";

type TestComponent = (props: { children: JSX.Element }) => JSX.Element;

/** Counterpart of React's `act`: runs the callback and lets the chart settle. */
export function act(callback: () => void): void {
  callback();
  flush();
}

export function createAnimatedTestCase(Component: TestComponent) {
  return function renderTestCase(): {
    container: HTMLElement;
    animationManager: CompositeAnimationManager;
    rerender: (NextComponent: TestComponent) => void;
    unmount: () => void;
  } {
    cleanup();
    const animationManager = new CompositeAnimationManager();
    const [component, setComponent] = createSignal({ Component });

    const settle = (): void => {
      flush();
      act(() => {
        vi.runOnlyPendingTimers();
      });
    };

    const { container, unmount } = render(() => (
      <AnimationControllerProvider value={animationManager.factory}>
        <Dynamic component={component().Component}>{null}</Dynamic>
      </AnimationControllerProvider>
    ));
    settle();

    const ids = Array.from(container.querySelectorAll("[id]"), (element) => element.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);

    return {
      container,
      animationManager,
      rerender: (NextComponent) => {
        setComponent({ Component: NextComponent });
        settle();
      },
      unmount,
    };
  };
}
