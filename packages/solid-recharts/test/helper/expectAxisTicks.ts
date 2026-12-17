import { expect } from "vitest";
import { assertNotNull } from "./assertNotNull";

/*
 * Ported from recharts 3.11.3 test/helper/expectAxisTicks.tsx (the DOM-query part).
 */

export type ExpectedTick = {
  textContent: string | null;
  x: string | null;
  y: string | null;
};

function normalizeDateString(str: string | null): string | null {
  if (!str) return str;
  return str.replace(/\(.*?\)/, "(Coordinated Universal Time)");
}

function readTicks(container: Element, tickLabelsSelector: string): ReadonlyArray<ExpectedTick> {
  const allTicks = container.querySelectorAll(
    `${tickLabelsSelector} .recharts-cartesian-axis-tick-value`,
  );
  assertNotNull(allTicks);
  return Array.from(allTicks).map((tick) => ({
    textContent: normalizeDateString(tick.textContent),
    x: tick.getAttribute("x"),
    y: tick.getAttribute("y"),
  }));
}

export function expectXAxisTicks(
  container: Element,
  expectedTicks: ReadonlyArray<ExpectedTick>,
): void {
  expect(readTicks(container, ".recharts-xAxis-tick-labels")).toEqual(expectedTicks);
}

export function expectYAxisTicks(
  container: Element,
  expectedTicks: ReadonlyArray<ExpectedTick>,
): void {
  expect(readTicks(container, ".recharts-yAxis-tick-labels")).toEqual(expectedTicks);
}
