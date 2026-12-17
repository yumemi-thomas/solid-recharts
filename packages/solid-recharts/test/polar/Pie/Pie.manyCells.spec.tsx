// Not a recharts port: a Pie with thousands of <Cell> children.
//
// recharts finds the cells with `findAllByType(props.children, Cell)` and spreads each cell's props
// into its data entry when it computes the sectors (src/polar/Pie.tsx:627, 1119). Here the cells are
// collected while the children render, and their props are copied in chunks, so that no computation
// subscribes to one source per cell (`HUGE_FAN_IN` from 2000 sources; the global diagnostics guard in
// test/setup.ts fails a test on it), and the sectors are drawn once, with their cells.
import { describe, expect, it } from "vitest";
import { createSignal, flush, For } from "solid-js";
import { render } from "@solidjs/testing-library";
import { Cell, Pie, PieChart, Tooltip } from "../../../src";
import { mockGetBoundingClientRect } from "../../helper/mockGetBoundingClientRect";

const COLORS = ["#ff0000", "#00ff00", "#0000ff"];

const sectorFills = (container: HTMLElement): Array<string | null> =>
  [...container.querySelectorAll(".recharts-pie-sector path")].map((path) =>
    path.getAttribute("fill"),
  );

describe("<Pie /> with many <Cell> children", () => {
  it("draws 2000 sectors with the colors of their 2000 cells, without a diagnostic", () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const data = Array.from({ length: 2000 }, (_unused, i) => ({
      name: `s${i}`,
      value: 1 + (i % 7),
    }));
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Tooltip />
        <Pie data={data} dataKey="value" isAnimationActive={false}>
          {/* The index accessor makes every fill a reactive getter: a source per cell. */}
          <For each={data}>{(_entry, index) => <Cell fill={COLORS[index() % 3]} />}</For>
        </Pie>
      </PieChart>
    ));
    flush();

    const fills = sectorFills(container);
    expect(fills).toHaveLength(2000);
    expect(fills.slice(0, 4)).toEqual(["#ff0000", "#00ff00", "#0000ff", "#ff0000"]);
    expect(fills[1999]).toBe(COLORS[1999 % 3]);
  });

  it("follows a Cell prop past the first few hundred cells, and cells added later", () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const data = Array.from({ length: 600 }, (_unused, i) => ({ name: `s${i}`, value: 1 }));
    const [count, setCount] = createSignal(300);
    const [special, setSpecial] = createSignal("#123456");
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data} dataKey="value" isAnimationActive={false}>
          <For each={data.slice(0, count())}>
            {(_entry, index) => <Cell fill={index() === 280 ? special() : "#ff0000"} />}
          </For>
        </Pie>
      </PieChart>
    ));
    flush();
    expect(sectorFills(container)[280]).toBe("#123456");
    expect(sectorFills(container)[299]).toBe("#ff0000");
    expect(sectorFills(container)[450]).not.toBe("#ff0000");

    setSpecial("#abcdef");
    flush();
    expect(sectorFills(container)[280]).toBe("#abcdef");

    setCount(600);
    flush();
    expect(sectorFills(container)[450]).toBe("#ff0000");
    expect(sectorFills(container)[280]).toBe("#abcdef");
  });
});
