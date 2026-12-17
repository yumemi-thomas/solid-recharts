// Not a recharts port: pins the element identity that recharts' key gives the labels of a Pie
// (`label-${entry.startAngle}-${entry.endAngle}-${entry.midAngle}-${i}`, src/polar/Pie.tsx:912-916).
// React keeps the label of a sector whose angles did not change, and mounts a new one when they did.
import { describe, expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { Pie, PieChart } from "../../src";

const data = [
  { name: "a", value: 400 },
  { name: "b", value: 300 },
  { name: "c", value: 300 },
  { name: "d", value: 200 },
];

const labelGroups = (container: Element): Element[] =>
  [...container.querySelectorAll(".recharts-pie-label-text")].map(
    (text) => text.parentElement ?? text,
  );

describe("keyed pie labels", () => {
  it("keeps the labels of sectors whose angles did not change", () => {
    const [fill, setFill] = createSignal("#8884d8");
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data} dataKey="value" fill={fill()} label isAnimationActive={false} />
      </PieChart>
    ));
    flush();
    const before = labelGroups(container);
    expect(before).toHaveLength(4);

    setFill("#82ca9d");
    flush();
    expect(labelGroups(container)).toEqual(before);
  });

  it("mounts new labels when the angles of their sectors change", () => {
    const [values, setValues] = createSignal(data);
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={values()} dataKey="value" label isAnimationActive={false} />
      </PieChart>
    ));
    flush();
    const before = labelGroups(container);
    expect(before).toHaveLength(4);

    setValues(data.map((entry, index) => (index === 0 ? { ...entry, value: 800 } : entry)));
    flush();
    const after = labelGroups(container);
    expect(after).toHaveLength(4);
    after.forEach((group, index) => {
      expect(group).not.toBe(before[index]);
    });
  });
});
