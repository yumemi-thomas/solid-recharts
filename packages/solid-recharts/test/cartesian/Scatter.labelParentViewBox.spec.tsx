// Not a ported spec: recharts 3.11.3 gives each Scatter label entry the chart's viewBox as
// `parentViewBox` (src/cartesian/Scatter.tsx:645-652, 689), so a label to the left or right of a
// symbol may use the chart's width instead of the symbol's.
import { expect, it } from "vitest";
import { render } from "@solidjs/testing-library";
import { untrack } from "solid-js";
import { LabelList, Scatter, ScatterChart, XAxis, YAxis } from "../../src";

it("a Scatter LabelList entry carries the chart viewBox as parentViewBox", () => {
  const seen: unknown[] = [];
  render(() => (
    <ScatterChart width={400} height={300}>
      <XAxis dataKey="x" type="number" />
      <YAxis dataKey="y" />
      <Scatter data={[{ x: 10, y: 20, name: "Point Alpha" }]} isAnimationActive={false}>
        <LabelList
          dataKey="name"
          position="right"
          content={(props) => {
            seen.push(untrack(() => props.parentViewBox));
            return null;
          }}
        />
      </Scatter>
    </ScatterChart>
  ));
  // recharts 3.11.3 in Chromium: parentViewBox = { x: 65, y: 5, width: 330, height: 260 }
  expect(seen.at(-1)).toEqual({ x: 65, y: 5, width: 330, height: 260 });
});
