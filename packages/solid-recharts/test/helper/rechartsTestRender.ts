// Solid counterpart of `rechartsTestRender` in recharts 3.11.3 test/helper/createSelectorTestCase.tsx:
// renders a chart, lets its registration effects settle, and checks that HTML ids are unique.
import { flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/testing-library";
import { expect, vi } from "vitest";

/**
 * @param chart thunk of the chart (or part of it) to render
 */
export function rechartsTestRender(chart: () => JSX.Element): {
  container: HTMLElement;
  unmount: () => void;
} {
  const { container, unmount } = render(chart);
  // Store writes are batched, and registration effects dispatch during the flush.
  flush();
  flush();
  flush();
  // As upstream does: an active bar, for example, turns active one animation frame after it mounts.
  vi.runOnlyPendingTimers();
  flush();
  const ids = Array.from(container.querySelectorAll("[id]"), (element) => element.id);
  expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  return { container, unmount };
}
