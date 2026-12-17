// Ported from recharts 3.11.3 src/util/useElementSize.ts.
//
// Solid deviations: the size comes back as an accessor, and `options` is read reactively, so pass
// getters for values that change. The element is measured from an effect: a Solid ref runs when the
// element is created, before it is in the document and has a layout.
import { type Accessor, createEffect, createSignal, untrack } from "solid-js";
import { Size } from "./types";

/**
 * Which box of an element to measure.
 *
 * - `content-box`: without padding, border, and scrollbar. A chart renders inside this box.
 * - `border-box`: including padding and border. This is how much space an element takes up, for example a Legend.
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/CSS/box-sizing}
 */
export type MeasuredBox = "content-box" | "border-box";

function parsePixels(value: string): number {
  const parsed = parseFloat(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isPixels(value: string): boolean {
  return value.endsWith("px");
}

/**
 * Measures the border box from the computed style, keeping fractional pixels.
 * `offsetWidth` and `offsetHeight` would round to whole pixels, which moves whatever is positioned around the element.
 *
 * @param element the element to measure
 * @param computedStyle the computed style of the element
 * @returns the width and height of the border box
 */
function getBorderBoxSize(element: HTMLElement, computedStyle: CSSStyleDeclaration): Size {
  if (
    element.getClientRects().length === 0 ||
    !isPixels(computedStyle.width) ||
    !isPixels(computedStyle.height)
  ) {
    /*
     * The computed size is not a used layout size. This happens when the element has no layout box
     * (`display: none` on it or on an ancestor), where the computed style still has any width and height
     * set in CSS, but offsetWidth and offsetHeight are 0. It also happens for `auto` on an inline element,
     * and in jsdom, which does no layout.
     */
    return { width: element.offsetWidth, height: element.offsetHeight };
  }
  const width = parsePixels(computedStyle.width);
  const height = parsePixels(computedStyle.height);
  if (computedStyle.boxSizing === "border-box") {
    return { width, height };
  }
  return {
    width:
      width +
      parsePixels(computedStyle.paddingLeft) +
      parsePixels(computedStyle.paddingRight) +
      parsePixels(computedStyle.borderLeftWidth) +
      parsePixels(computedStyle.borderRightWidth),
    height:
      height +
      parsePixels(computedStyle.paddingTop) +
      parsePixels(computedStyle.paddingBottom) +
      parsePixels(computedStyle.borderTopWidth) +
      parsePixels(computedStyle.borderBottomWidth),
  };
}

/**
 * Measures the layout size of an element.
 *
 * Unlike `getBoundingClientRect()`, this reads the layout size, which CSS transforms do not affect.
 * An element that mounts inside a scaled parent (for example during an animation) gets its real size,
 * and the size stays right after the transform goes away, even though ResizeObserver does not fire then.
 *
 * The content box is in whole pixels, because charts render at whole pixel sizes.
 * The border box keeps fractional pixels, because other elements are positioned around it.
 *
 * @param element the element to measure
 * @param box which box to measure
 * @returns the width and height of the box
 */
export function getElementSize(element: HTMLElement, box: MeasuredBox): Size {
  const computedStyle = window.getComputedStyle(element);
  if (box === "border-box") {
    return getBorderBoxSize(element, computedStyle);
  }
  // clientWidth and clientHeight include padding, but not border or scrollbar
  const horizontalPadding =
    parsePixels(computedStyle.paddingLeft) + parsePixels(computedStyle.paddingRight);
  const verticalPadding =
    parsePixels(computedStyle.paddingTop) + parsePixels(computedStyle.paddingBottom);
  return {
    width: Math.max(0, Math.round(element.clientWidth - horizontalPadding)),
    height: Math.max(0, Math.round(element.clientHeight - verticalPadding)),
  };
}

export type UseElementSizeOptions = {
  /**
   * Which box of the element to measure.
   */
  box: MeasuredBox;
  /**
   * The size to return before the first measurement, and when the element is not measured at all.
   * Only the first value is used.
   */
  initialSize: Size;
  /**
   * If true, measures again whenever ResizeObserver reports that the element changed size.
   * If false, measures once when the element attaches.
   */
  observe: boolean;
  /**
   * Only applies when `observe` is true. If ResizeObserver is not available, for example in jsdom,
   * true measures once when the element attaches, and false keeps `initialSize`.
   * @default true
   */
  measureWithoutResizeObserver?: boolean;
  /**
   * Measures at most once in this many milliseconds after a ResizeObserver notification. 0 measures on every one.
   * @default 0
   */
  throttleMs?: number;
  /**
   * Ignores size changes of this many pixels or fewer. Use this to break loops where the size of an element
   * changes the layout, which changes the size of the element again.
   * @default 0
   */
  threshold?: number;
  /**
   * Measures again when any of these change. Use this for values that change the content of the element,
   * when the content may change size without the element itself resizing. Make it a getter that reads
   * the reactive values.
   */
  readonly extraDependencies?: ReadonlyArray<unknown>;
  /**
   * Called with the measured size after every ResizeObserver notification, including the first one.
   */
  onResize?: ((size: Size) => void) | undefined;
};

/**
 * Ref callback returned by {@link useElementSize}.
 *
 * Pass this to a DOM element's `ref` prop to start measuring it.
 *
 * @param node - the DOM element to measure, or `null` to stop. Solid does not call a ref when the
 * element unmounts; the observer disconnects together with the component that called the hook.
 */
export type SetMeasuredElement = (node: HTMLElement | null) => void;

function hasSignificantChange(previous: Size, next: Size, threshold: number): boolean {
  return (
    Math.abs(previous.width - next.width) > threshold ||
    Math.abs(previous.height - next.height) > threshold
  );
}

/** Calls `callback` once, `delay` after the first call of every burst. */
function throttleTrailing(callback: () => void, delay: number): { (): void; cancel(): void } {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  return Object.assign(
    () => {
      timeoutId ??= setTimeout(() => {
        timeoutId = undefined;
        callback();
      }, delay);
    },
    {
      cancel() {
        clearTimeout(timeoutId);
        timeoutId = undefined;
      },
    },
  );
}

/**
 * Measures the layout size of a DOM element, and optionally keeps measuring it as it resizes.
 *
 * Every measurement reads the layout size from the element itself, see {@link getElementSize}.
 * ResizeObserver only tells this hook when to measure again.
 *
 * @param options see {@link UseElementSizeOptions}
 * @returns [size, setMeasuredElement]. Pass the setter to a DOM element ref like this: `<div ref={setMeasuredElement}>`
 */
export function useElementSize(
  options: UseElementSizeOptions,
): [Accessor<Size>, SetMeasuredElement] {
  const initialSize = untrack(() => options.initialSize);
  const [size, setSize] = createSignal<Size>(initialSize);
  const [element, setElement] = createSignal<HTMLElement | null>(null, { ownedWrite: true });

  // Plain copies for the callbacks below, which must not read signals.
  let currentSize = initialSize;
  let measureAgain: (() => void) | null = null;

  createEffect(
    () => {
      const { box, observe, measureWithoutResizeObserver = true, throttleMs = 0 } = options;
      const { threshold = 0 } = options;
      return {
        node: element(),
        box,
        observe,
        measureWithoutResizeObserver,
        throttleMs,
        threshold,
      };
    },
    ({ node, box, observe, measureWithoutResizeObserver, throttleMs, threshold }) => {
      const canObserve = observe && typeof ResizeObserver !== "undefined";
      if (node == null || (observe && !canObserve && !measureWithoutResizeObserver)) {
        return;
      }

      const measure = (): Size => {
        const measured = getElementSize(node, box);
        if (hasSignificantChange(currentSize, measured, threshold)) {
          currentSize = measured;
          setSize(measured);
        }
        return measured;
      };
      measure();

      if (!observe) {
        return;
      }
      measureAgain = measure;
      if (!canObserve) {
        return () => {
          measureAgain = null;
        };
      }

      const onObserved = (): void => {
        const measured = measure();
        untrack(() => options.onResize)?.(measured);
      };
      const throttled = throttleMs > 0 ? throttleTrailing(onObserved, throttleMs) : null;
      const observer = new ResizeObserver(throttled ?? onObserved);
      // Observe the same box that this hook measures, so that a padding or border change notifies too
      observer.observe(node, { box });
      return () => {
        measureAgain = null;
        observer.disconnect();
        throttled?.cancel();
      };
    },
  );

  createEffect(
    () => [...(options.extraDependencies ?? [])],
    () => {
      measureAgain?.();
    },
    { defer: true },
  );

  return [
    size,
    (node) => {
      setElement(() => node);
    },
  ];
}
