// Not a recharts port: pins how <Pie> mounts its children. recharts renders them once,
// inside SectorsWithAnimation, under a PolarLabelContextProvider fed by the first sector
// (vendor/recharts-reference/src/polar/Pie.tsx:1016-1026), so a data update keeps them
// mounted; and renders none at all while the Pie is hidden or has no sectors
// (:1071-1074, `if (hide || sectors == null) return <Layer … />`).
import { createEffect, createSignal, flush, For, onCleanup } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { render } from "@solidjs/testing-library";
import { Cell, Label, LabelList, Pie, PieChart } from "../../../src";
import { usePolarLabelContext } from "../../../src/component/Label";

const rows = (values: ReadonlyArray<number>): ReadonlyArray<{ name: string; value: number }> =>
  values.map((value, i) => ({ name: `Group ${i}`, value }));

function setup() {
  const mounted = vi.fn();
  const unmounted = vi.fn();
  const viewBox = vi.fn();
  // A child that records its lifecycle and the polar label context it is rendered under.
  const Probe = () => {
    mounted();
    onCleanup(unmounted);
    const polarViewBox = usePolarLabelContext();
    createEffect(
      () => polarViewBox(),
      (value) => viewBox(value),
    );
    return <text class="pie-child-probe">child</text>;
  };
  return { mounted, unmounted, viewBox, Probe };
}

describe("Pie children", () => {
  it("are mounted once and stay mounted while the data and the geometry update", () => {
    const { mounted, unmounted, viewBox, Probe } = setup();
    const [data, setData] = createSignal(rows([10, 20, 30]));
    const [cx, setCx] = createSignal(100);
    const [outerRadius, setOuterRadius] = createSignal(60);
    const { container } = render(() => (
      <PieChart width={400} height={300}>
        <Pie
          data={data()}
          dataKey="value"
          cx={cx()}
          cy={120}
          innerRadius={20}
          outerRadius={outerRadius()}
          isAnimationActive={false}
        >
          <Probe />
        </Pie>
      </PieChart>
    ));
    flush();

    const probe = container.querySelector(".pie-child-probe");
    expect(probe).not.toBeNull();
    // Created exactly once: not while the Pie has no sectors yet, not when they appear.
    expect(mounted).toHaveBeenCalledTimes(1);
    // The default 5px chart margin offsets the pie centre.
    expect(viewBox).toHaveBeenLastCalledWith(
      expect.objectContaining({ cx: 105, cy: 125, innerRadius: 20, outerRadius: 60 }),
    );

    setData(rows([30, 20, 10, 5]));
    flush();
    setCx(150);
    setOuterRadius(80);
    flush();

    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
    expect(container.querySelector(".pie-child-probe")).toBe(probe);
    // The label context still follows the first sector.
    expect(viewBox).toHaveBeenLastCalledWith(
      expect.objectContaining({ cx: 155, cy: 125, innerRadius: 20, outerRadius: 80 }),
    );
  });

  it("are not rendered while the Pie is hidden", () => {
    const { mounted, unmounted, Probe } = setup();
    const [hide, setHide] = createSignal(true);
    const { container } = render(() => (
      <PieChart width={400} height={300}>
        <Pie
          hide={hide()}
          data={rows([10, 20, 30])}
          dataKey="value"
          cx={100}
          cy={120}
          outerRadius={60}
          isAnimationActive={false}
        >
          <Probe />
        </Pie>
      </PieChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-pie")).toHaveLength(1);
    expect(container.querySelectorAll(".pie-child-probe")).toHaveLength(0);
    expect(mounted).not.toHaveBeenCalled();

    setHide(false);
    flush();
    expect(container.querySelectorAll(".pie-child-probe")).toHaveLength(1);
    expect(mounted).toHaveBeenCalledTimes(1);

    setHide(true);
    flush();
    expect(container.querySelectorAll(".pie-child-probe")).toHaveLength(0);
    expect(unmounted).toHaveBeenCalledTimes(1);
  });

  it("are not rendered while the Pie has no sectors, and mount once they appear", () => {
    const { mounted, Probe } = setup();
    // All values are zero, so there is nothing to draw (`computePieSectors` yields no sectors).
    const [data, setData] = createSignal(rows([0, 0, 0]));
    const { container } = render(() => (
      <PieChart width={400} height={300}>
        <Pie
          data={data()}
          dataKey="value"
          cx={100}
          cy={120}
          outerRadius={60}
          isAnimationActive={false}
        >
          <Probe />
        </Pie>
      </PieChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-pie")).toHaveLength(1);
    expect(container.querySelectorAll(".recharts-pie-sector")).toHaveLength(0);
    expect(container.querySelectorAll(".pie-child-probe")).toHaveLength(0);
    expect(mounted).not.toHaveBeenCalled();

    setData(rows([10, 20, 30]));
    flush();
    expect(container.querySelectorAll(".recharts-pie-sector")).toHaveLength(3);
    expect(container.querySelectorAll(".pie-child-probe")).toHaveLength(1);
    expect(mounted).toHaveBeenCalledTimes(1);
  });
});

// A data update re-reads the <Cell>s of a `<For>`; recharts finds them in the new children with
// `findAllByType` (src/polar/Pie.tsx:627) while React keeps the other children mounted. In Chromium,
// recharts 3.11.3 keeps the element of a Pie's <Label> across such an update.
describe("Pie children next to a <For> of Cells", () => {
  const colors = ["#f00", "#0f0", "#00f"];
  const named = (count: number): ReadonlyArray<{ name: string; value: number }> =>
    Array.from({ length: count }, (_unused, i) => ({
      name: `P${i}`,
      value: 100 + ((i * 37) % 200),
    }));
  const bumpFourth = (prev: ReadonlyArray<{ name: string; value: number }>) =>
    prev.map((row, i) => (i === 3 ? { ...row, value: row.value + 1 } : row));

  it("keep the element of a <Label> when a value changes", () => {
    const [data, setData] = createSignal(named(10));
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data()} dataKey="value" isAnimationActive={false}>
          <Label value="center" position="center" />
          <For each={data()}>{(_row, i) => <Cell fill={colors[i() % 3]} />}</For>
        </Pie>
      </PieChart>
    ));
    flush();
    const label = container.querySelector(".recharts-label");
    expect(label).not.toBeNull();

    setData(bumpFourth);
    flush();
    expect(container.querySelector(".recharts-label")).toBe(label);
  });

  it("keep the element of a <LabelList> when a value changes", () => {
    const [data, setData] = createSignal(named(10));
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data()} dataKey="value" isAnimationActive={false}>
          <LabelList dataKey="name" />
          <For each={data()}>{(_row, i) => <Cell fill={colors[i() % 3]} />}</For>
        </Pie>
      </PieChart>
    ));
    flush();
    const list = container.querySelector(".recharts-label-list");
    expect(list).not.toBeNull();

    setData(bumpFourth);
    flush();
    expect(container.querySelector(".recharts-label-list")).toBe(list);
  });

  it("mount a child component once while rows are appended, and color the new sector", () => {
    const { mounted, unmounted, Probe } = setup();
    const [data, setData] = createSignal(named(3));
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data()} dataKey="value" isAnimationActive={false}>
          <Probe />
          <For each={data()}>{(_row, i) => <Cell fill={colors[i() % 3]} />}</For>
        </Pie>
      </PieChart>
    ));
    flush();

    setData((prev) => [...prev, { name: "P3", value: 50 }]);
    flush();
    const fills = [...container.querySelectorAll(".recharts-pie-sector path")].map((path) =>
      path.getAttribute("fill"),
    );
    expect(fills).toEqual(["#f00", "#0f0", "#00f", "#f00"]);
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
  });
});
