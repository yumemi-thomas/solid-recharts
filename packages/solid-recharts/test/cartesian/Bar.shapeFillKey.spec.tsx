// recharts gives the shapes of a Bar `{ ...props, fill: fillColor }` (src/cartesian/Bar.tsx:1459-1461, 914-917),
// so a `shape` function finds a `fill` key also when the Bar has no fill. Expected value: recharts 3.11.3 in
// Chromium (review round 4, N1).
import { describe, expect, it } from "vitest";
import { flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/testing-library";
import { Bar, BarChart, type BarShapeProps, XAxis, YAxis } from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

describe("a Bar shape function receives a `fill` key, as in recharts", () => {
  it("'fill' is among the keys of the shape props when the Bar has no fill", () => {
    mockGetBoundingClientRect({ width: 400, height: 300 });
    const keys: string[][] = [];
    const shape = (props: BarShapeProps): JSX.Element => {
      keys.push(Object.keys(props));
      return <rect />;
    };
    render(() => (
      <BarChart width={400} height={300} data={[{ name: "A", uv: 400 }]}>
        <XAxis dataKey="name" />
        <YAxis />
        <Bar dataKey="uv" shape={shape} isAnimationActive={false} />
      </BarChart>
    ));
    flush();
    expect(keys.at(-1)).toContain("fill");
  });
});
