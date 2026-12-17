// Ported from recharts 3.8.1 test/helper/expectScatterPoints.ts (commit 7a23854).
import { expect } from "vitest";
import { assertNotNull } from "./assertNotNull";

export type ExpectedPoint = {
  cx: string;
  cy: string;
  transform: string;
  d: string;
  width: string;
  height: string;
};

export function getAllScatterPoints(container: Element): ReadonlyArray<SVGPathElement> {
  return Array.from(container.querySelectorAll(".recharts-scatter-symbol .recharts-symbols"));
}

function mapScatterPoints(container: Element): ReadonlyArray<ExpectedPoint> {
  assertNotNull(container);
  return getAllScatterPoints(container).map((point) => ({
    cx: point.getAttribute("cx") ?? "",
    cy: point.getAttribute("cy") ?? "",
    transform: point.getAttribute("transform") ?? "",
    d: point.getAttribute("d") ?? "",
    width: point.getAttribute("width") ?? "",
    height: point.getAttribute("height") ?? "",
  }));
}

export function expectScatterPoints(
  container: Element,
  expectedPoints: ReadonlyArray<ExpectedPoint>,
) {
  expect(mapScatterPoints(container)).toEqual(expectedPoints);
}
