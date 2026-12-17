// Not a ported spec (recharts has none for this file). recharts dispatches setChartData only when the
// `chartData` reference changes (src/context/chartDataContext.tsx:12-23, useEffect deps
// [chartData, dispatch, isPanorama]), so a `data` prop that re-evaluates to the same array keeps the
// Brush selection.
import { expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { fireEvent, render } from "@solidjs/testing-library";
import { Brush, Line, LineChart } from "../../src";

const rows = ["a", "b", "c", "d", "e", "f"].map((name, i) => ({ name, uv: i + 1 }));

it("keeps the Brush selection when the data prop re-evaluates to the same array", () => {
  const [state, setState] = createSignal({ data: rows, unrelated: 0 });
  const { container } = render(() => (
    <LineChart width={400} height={200} data={state().data}>
      <Line dataKey="uv" isAnimationActive={false} />
      <Brush dataKey="name" />
    </LineChart>
  ));
  flush();
  const start = container.querySelectorAll(".recharts-brush-traveller")[0];
  if (start == null) {
    throw new Error("no brush traveller");
  }
  fireEvent.focus(start);
  fireEvent.keyDown(start, { key: "ArrowRight" });
  fireEvent.blur(start);
  flush();
  expect(container.querySelectorAll(".recharts-line-dot")).toHaveLength(5);

  setState({ data: rows, unrelated: 1 }); // same data array
  flush();
  expect(container.querySelectorAll(".recharts-line-dot")).toHaveLength(5);

  setState({ data: [...rows], unrelated: 2 }); // a new array resets the selection, as in recharts
  flush();
  expect(container.querySelectorAll(".recharts-line-dot")).toHaveLength(6);
});
