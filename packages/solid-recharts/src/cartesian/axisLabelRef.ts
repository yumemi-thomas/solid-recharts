import { createSignal, type Accessor } from "solid-js";
import type { ImplicitLabelType } from "../component/Label";

/**
 * Captures an element of `CartesianAxis` (the axis label, or the group of the tick labels), so that
 * `height="auto"` / `width="auto"` can measure it. The element is a signal: it renders into a z-index
 * portal that may not exist yet when the first measurement runs, so the measuring effect must run again
 * once it does. `ownedWrite`: the ref callback runs while the element is being created.
 */
export function createAxisElementRef<T extends Element>(): {
  element: Accessor<T | undefined>;
  ref: (element: T) => void;
} {
  const [element, setElement] = createSignal<T | undefined>(undefined, {
    ownedWrite: true,
  });
  return {
    element,
    ref: (next) => {
      setElement(() => next);
    },
  };
}

/**
 * The captured element if it is still on the page. A ref callback is never called
 * again when its element is removed (the axis lost its `label`), so the signal can
 * still hold a detached element that would otherwise be measured.
 */
export function mountedElement<T extends Element>(element: T | undefined): T | undefined {
  return element?.isConnected === true ? element : undefined;
}

/**
 * The tick labels that `height="auto"` / `width="auto"` measures.
 * - `undefined` while the labels, or the axis itself, are not rendered yet: there is nothing to decide
 * - `null` if the axis never had labels. Its size becomes zero, and that hides the axis.
 * - empty once the labels are gone. The axis line and the axis label stay.
 */
export function labelsToMeasure(
  renderedTickCount: number | undefined,
  labels: SVGGElement | undefined,
): ArrayLike<Element> | null | undefined {
  if (renderedTickCount == null) {
    return undefined;
  }
  if (renderedTickCount === 0) {
    return labels == null ? null : [];
  }
  return mountedElement(labels)?.getElementsByClassName("recharts-cartesian-axis-tick-value");
}

/**
 * Reads every field of an object label, so that an effect that measures the label runs again
 * when one of them changes while the object stays the same (a reactive `value` that becomes null).
 */
export function readLabel(label: ImplicitLabelType | undefined): ImplicitLabelType | undefined {
  return typeof label === "object" && label !== null ? { ...label } : label;
}
