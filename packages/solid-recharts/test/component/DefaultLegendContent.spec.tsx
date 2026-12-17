// recharts DefaultLegendContent.tsx:342, 428 pass `iconType ?? data.type` to <Symbols>, whose
// default type is "circle" (Symbols.tsx:139).
import { expect, it } from "vitest";
import { render } from "@solidjs/testing-library";
import { DefaultLegendContent } from "../../src";

it("draws the Symbols default (circle) for an entry without a type", () => {
  const { container } = render(() => (
    <DefaultLegendContent payload={[{ value: "x", color: "red" }]} />
  ));
  const icon = container.querySelector(".recharts-legend-item path.recharts-symbols");
  // recharts 3.11.3 in Chromium: d="M16,0A16,16,0,1,1,-16,0A16,16,0,1,1,16,0"
  expect(icon?.getAttribute("d")).toBe("M16,0A16,16,0,1,1,-16,0A16,16,0,1,1,16,0");
});
