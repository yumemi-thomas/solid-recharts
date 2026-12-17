// Counterpart of recharts' `userEventSetup`. user-event is not a dependency here,
// so each action fires the DOM events that user-event sends for it, in browser order.
import { flush } from "solid-js";
import { fireEvent } from "@solidjs/testing-library";

/** The element and its ancestors, outermost first: `mouseenter` does not bubble, each of them gets its own. */
function ancestorsFirst(element: Element): ReadonlyArray<Element> {
  const result: Element[] = [];
  for (let current: Element | null = element; current != null; current = current.parentElement) {
    result.unshift(current);
  }
  return result;
}

function focusableParent(element: Element): HTMLElement | SVGElement | null {
  const parent = element.closest("[tabindex], button, a[href], input, select, textarea");
  return parent instanceof HTMLElement || parent instanceof SVGElement ? parent : null;
}

export function hover(element: Element): void {
  fireEvent.mouseOver(element);
  for (const entered of ancestorsFirst(element)) {
    fireEvent(entered, new MouseEvent("mouseenter", { bubbles: false }));
  }
  fireEvent.mouseMove(element);
  flush();
}

export function unhover(element: Element): void {
  fireEvent.mouseMove(element);
  fireEvent.mouseOut(element);
  for (const left of ancestorsFirst(element).toReversed()) {
    fireEvent(left, new MouseEvent("mouseleave", { bubbles: false }));
  }
  flush();
}

/** Clicks an element that the pointer is not over yet, so it starts with a hover. */
export function click(element: Element): void {
  hover(element);
  fireEvent.mouseDown(element);
  const focusTarget = focusableParent(element);
  if (focusTarget == null) {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  } else {
    focusTarget.focus();
  }
  fireEvent.mouseUp(element);
  fireEvent.click(element);
  flush();
}

/** Moves the focus to the next element in the tab order, or out of the document after the last one. */
export function tab(): void {
  const { activeElement } = document;
  fireEvent.keyDown(activeElement ?? document.body, { key: "Tab" });
  const tabStops = Array.from(
    document.querySelectorAll<HTMLElement | SVGElement>(
      "[tabindex], button, a[href], input, select, textarea",
    ),
  ).filter((element) => element.tabIndex >= 0);
  const next = tabStops.find(
    (element) =>
      activeElement == null ||
      activeElement === document.body ||
      (activeElement.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  );
  if (next != null) {
    next.focus();
  } else if (activeElement instanceof HTMLElement || activeElement instanceof SVGElement) {
    activeElement.blur();
  }
  fireEvent.keyUp(document.activeElement ?? document.body, { key: "Tab" });
  flush();
}

/** Presses and releases a key on the focused element. */
export function pressKey(key: string): void {
  fireEvent.keyDown(document.activeElement ?? document.body, { key });
  fireEvent.keyUp(document.activeElement ?? document.body, { key });
  flush();
}
