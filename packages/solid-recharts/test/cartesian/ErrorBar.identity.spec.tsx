// recharts keys each error bar group by `bar-${x}-${y}-${value}-${dataIndex}` and each whisker line by its
// coordinates (ErrorBar.tsx:233, 246), so React keeps the elements of the whiskers that did not move, and
// their CSS transition does not start over. The CSSTransitionAnimate of a kept line restarts only when one of
// its effect dependencies changes (CSSTransitionAnimate.tsx:82-116).
import { expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { Bar, BarChart, ErrorBar, XAxis, YAxis } from "../../src";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

const data = [
  { name: "a", uv: 400, pv: 240, err: 40 },
  { name: "b", uv: 300, pv: 456, err: 60 },
  { name: "c", uv: 200, pv: 139, err: 20 },
];

it("keeps the whiskers of the data points that did not change", () => {
  mockGetBoundingClientRect({ width: 400, height: 300 });
  const [rows, setRows] = createSignal(data);
  const { container } = render(() => (
    <BarChart width={400} height={300} data={rows()}>
      <XAxis dataKey="name" />
      <YAxis domain={[0, 1000]} />
      <Bar dataKey="pv" isAnimationActive={false}>
        <ErrorBar dataKey="err" isAnimationActive={false} />
      </Bar>
    </BarChart>
  ));
  flush();
  const groups = [...container.querySelectorAll(".recharts-errorBar")];
  expect(groups).toHaveLength(3);

  setRows(data.map((entry, index) => (index === 1 ? { ...entry, err: 80 } : entry)));
  flush();
  const after = [...container.querySelectorAll(".recharts-errorBar")];
  expect(after[0]).toBe(groups[0]);
  expect(after[2]).toBe(groups[2]);
  expect(after[1]?.querySelectorAll("line")).toHaveLength(3);
});
