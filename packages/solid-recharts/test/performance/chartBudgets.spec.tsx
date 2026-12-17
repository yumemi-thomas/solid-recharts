// Not a recharts port: update-granularity budgets for the hot paths of a chart —
// tooltip hover and data updates — checked with @solidjs/diagnostics.
//
// Each scenario is captured once with attribution on (`captureArtifact`) and
// asserted against its entry in `budgets.json` (`assertBudgetFile`): a cap on the
// total re-runs it causes, on the unchanged ("wasted") recomputes among them, on
// named scopes, and the diagnostics it may emit. The budgets are the MEASURED
// values — reactive-graph counts are deterministic and, as the two data sizes
// below show, independent of the number of data points. A change that makes a hot
// path do more work fails here; to accept one, update the JSON and say why.
//
// Sending the SAME pointer position again (`mouse-move-same-point`) costs nothing: the
// slice writes (`patched`, ADR-0002) keep a node's reference when the new value equals
// the current one by value, so an event that lands on the data point already shown
// re-runs no scope. (It used to re-run ~30: the freshly built interaction node and its
// `coordinate` replaced the current ones every time.)
//
// Diagnostics: no scenario reports any, except one `EFFECT_RELAY_TEAR` in two (the
// only code budgets.json allows; its other entries are the `gate/…` steps of
// chartDiagnosticsGate.spec.tsx): a Sankey mount, whose computed
// data is derived from its props and reaches the store from an effect one flush later,
// and a move between the items of a 1000-point Bar with an active shape (ADR-0002,
// "Diagnostics"). The scenario asserts its capture, then the global guard accepts what
// its entry allows (`assertScenarioBudget`).
//
// Two more groups pin other properties:
//  - 1000-point charts mount in the same number of re-runs as 5-point ones and report
//    no wide-scope or fan-in findings — the data arrays are stored opaque (frozen), so
//    the many scopes that read the rows subscribe to the array, not to each row, and
//    each row of a list draws its own element, so the list's insertion tracks no row.
//  - an axis that shows every tick (`interval={0}`) updates in the same number of re-runs
//    for 5 and 50 points: new data gives new tick objects with the same values, and the
//    axis keeps the ticks it drew. When one label of 1000 changes, only that tick renders again.
//  - moving the active item of a 1000-point Pie, Scatter or Bar with an active shape only
//    updates the two items that change: each item reads its own key of the selection.
import { describe, expect, it, vi } from "vitest";
import { createSignal, flush, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { assertBudgetFile, captureArtifact, parseBudgetFile } from "@solidjs/diagnostics";
import type { DiagnosticsArtifact } from "@solidjs/diagnostics";
import { fireEvent, render } from "@solidjs/testing-library";
import {
  Cell,
  Funnel,
  FunnelChart,
  Area,
  AreaChart,
  Bar,
  BarChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  Sankey,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "../../src";
import { exampleSankeyData } from "../_data";
import budgetsJson from "./budgets.json";
import { acceptInRunningTest } from "../utils/diagnostics-allowlist";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

// Round-tripped through `parseBudgetFile`, which validates the file's shape.
const budgets = parseBudgetFile(JSON.stringify(budgetsJson));

/**
 * Asserts the capture against the entry of its scenario in budgets.json, then lets the global
 * guard (test/setup.ts) accept the codes that entry allows, in this test only.
 */
function assertScenarioBudget(artifact: DiagnosticsArtifact): void {
  assertBudgetFile(artifact, budgets);
  const scenario = artifact.scenario;
  acceptInRunningTest((scenario == null ? undefined : budgets.scenarios[scenario]?.allow) ?? []);
}

type ChartKind = "line-chart" | "bar-chart";
type Datum = { name: string; uv: number; pv: number };

const makeData = (size: number, bump: number): Datum[] =>
  Array.from({ length: size }, (_unused, i) => ({
    name: `Page ${i}`,
    uv: 100 + ((i * 37) % 200) + bump,
    pv: 50 + i,
  }));

const Chart = (props: { kind: ChartKind; data: Datum[] }): JSX.Element => (
  <Show
    when={props.kind === "line-chart"}
    fallback={
      <BarChart width={400} height={400} data={props.data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Bar dataKey="uv" isAnimationActive={false} />
      </BarChart>
    }
  >
    <LineChart width={400} height={400} data={props.data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Tooltip />
      <Line dataKey="uv" isAnimationActive={false} />
    </LineChart>
  </Show>
);

// Pointer x positions (in a 400px chart) that land on different categories.
const FIRST_POINT_X = 160;
const SECOND_POINT_X = 260;

const hover = (wrapper: Element, clientX: number): void => {
  fireEvent.mouseMove(wrapper, { clientX, clientY: 100 });
  // mouseMove is throttled onto requestAnimationFrame (faked in test/setup.ts).
  vi.runOnlyPendingTimers();
  flush();
};

type Scenario =
  | "mount"
  | "mouse-enter"
  | "mouse-move-same-point"
  | "mouse-move-between-points"
  | "mouse-leave"
  | "data-update";

/** Mounts a chart, brings it to the scenario's starting state, then captures just the scenario. */
async function capture(
  kind: ChartKind,
  size: number,
  scenario: Scenario,
): Promise<DiagnosticsArtifact> {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const [data, setData] = createSignal(makeData(size, 0));
  const scenarioName = `${kind}/${scenario}`;

  if (scenario === "mount") {
    const { artifact } = await captureArtifact(
      () => {
        render(() => <Chart kind={kind} data={data()} />);
        flush();
      },
      { scenario: scenarioName },
    );
    return artifact;
  }

  const { container } = render(() => <Chart kind={kind} data={data()} />);
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  expect(wrapper).not.toBeNull();
  if (wrapper == null) {
    throw new Error("chart wrapper not rendered");
  }

  if (scenario !== "mouse-enter" && scenario !== "data-update") {
    hover(wrapper, FIRST_POINT_X);
  }

  const { artifact } = await captureArtifact(
    () => {
      switch (scenario) {
        case "mouse-enter":
          hover(wrapper, FIRST_POINT_X);
          break;
        case "mouse-move-same-point":
          hover(wrapper, FIRST_POINT_X);
          break;
        case "mouse-move-between-points":
          hover(wrapper, SECOND_POINT_X);
          break;
        case "mouse-leave":
          fireEvent.mouseLeave(wrapper);
          flush();
          break;
        case "data-update":
          setData(makeData(size, 1));
          flush();
          break;
      }
    },
    { scenario: scenarioName },
  );
  return artifact;
}

const SCENARIOS: ReadonlyArray<Scenario> = [
  "mount",
  "mouse-enter",
  "mouse-move-same-point",
  "mouse-move-between-points",
  "mouse-leave",
  "data-update",
];

// The same budget must hold for a small and a large data set: update granularity
// does not grow with the number of points.
const SIZES = [5, 50] as const;

describe.each<ChartKind>(["line-chart", "bar-chart"])("%s update budgets", (kind) => {
  it.each(SCENARIOS)("%s stays within its budget", async (scenario) => {
    for (const size of SIZES) {
      const artifact = await capture(kind, size, scenario);
      expect(artifact.scenario).toBe(`${kind}/${scenario}`);
      assertScenarioBudget(artifact);
    }
  });
});

// ---- series with their own data, and a Sankey --------------------------------------

async function captureMount(
  scenario: string,
  chart: () => JSX.Element,
): Promise<DiagnosticsArtifact> {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const { artifact } = await captureArtifact(
    () => {
      render(chart);
      flush();
    },
    { scenario },
  );
  return artifact;
}

describe("series with their own data", () => {
  it.each(SIZES)("scatter-chart/mount stays within its budget (%i points)", async (size) => {
    const data = makeData(size, 0);
    const artifact = await captureMount("scatter-chart/mount", () => (
      <ScatterChart width={400} height={400}>
        <XAxis dataKey="uv" type="number" />
        <YAxis dataKey="pv" type="number" />
        <Tooltip />
        <Scatter data={data} isAnimationActive={false} />
      </ScatterChart>
    ));
    assertScenarioBudget(artifact);
  });

  it.each(SIZES)("pie-chart/mount stays within its budget (%i points)", async (size) => {
    const data = makeData(size, 0);
    const artifact = await captureMount("pie-chart/mount", () => (
      <PieChart width={400} height={400}>
        <Tooltip />
        <Pie data={data} dataKey="uv" isAnimationActive={false} />
      </PieChart>
    ));
    assertScenarioBudget(artifact);
  });

  it("sankey/mount stays within its budget", async () => {
    const artifact = await captureMount("sankey/mount", () => (
      <Sankey width={600} height={400} data={exampleSankeyData}>
        <Tooltip />
      </Sankey>
    ));
    assertScenarioBudget(artifact);
  });
});

// ---- large data sets --------------------------------------------------------------

const LARGE = 1000;

describe(`${LARGE}-point charts`, () => {
  const data = makeData(LARGE, 0);

  it("line-chart/mount-large stays within its budget", async () => {
    const artifact = await captureMount("line-chart/mount-large", () => (
      <LineChart width={400} height={400} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Line dataKey="uv" dot={false} isAnimationActive={false} />
      </LineChart>
    ));
    assertScenarioBudget(artifact);
  });

  it("area-chart/mount-large stays within its budget", async () => {
    const artifact = await captureMount("area-chart/mount-large", () => (
      <AreaChart width={400} height={400} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Area dataKey="uv" isAnimationActive={false} />
      </AreaChart>
    ));
    assertScenarioBudget(artifact);
  });

  it("bar-chart/mount-large stays within its budget", async () => {
    const artifact = await captureMount("bar-chart/mount-large", () => (
      <BarChart width={400} height={400} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Bar dataKey="uv" isAnimationActive={false} />
      </BarChart>
    ));
    assertScenarioBudget(artifact);
  });

  it("scatter-chart/mount-large stays within its budget", async () => {
    const artifact = await captureMount("scatter-chart/mount-large", () => (
      <ScatterChart width={400} height={400}>
        <XAxis dataKey="uv" type="number" />
        <YAxis dataKey="pv" type="number" />
        <Tooltip />
        <Scatter data={data} isAnimationActive={false} />
      </ScatterChart>
    ));
    assertScenarioBudget(artifact);
  });

  it("pie-chart/mount-large stays within its budget", async () => {
    const artifact = await captureMount("pie-chart/mount-large", () => (
      <PieChart width={400} height={400}>
        <Tooltip />
        <Pie data={data} dataKey="uv" isAnimationActive={false} />
      </PieChart>
    ));
    assertScenarioBudget(artifact);
  });

  // A data update re-creates every bar, as recharts remounts them (`key={animationId}`,
  // src/animation/AnimatedItems.tsx:168-176): the re-runs stay few, and the cost is in creating the
  // rows, which these counts do not see (it is measured in the commit that slimmed the bar rows).
  it.each(["one-value-update-large", "append-large"] as const)(
    "bar-chart/%s stays within its budget",
    async (update) => {
      mockGetBoundingClientRect({ width: 400, height: 400 });
      const [barData, setBarData] = createSignal(data);
      render(() => (
        <BarChart width={400} height={400} data={barData()}>
          <XAxis dataKey="name" />
          <YAxis domain={[0, 1000]} />
          <Tooltip />
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ));
      flush();
      const { artifact } = await captureArtifact(
        () => {
          setBarData((previous) =>
            update === "append-large"
              ? [...previous, { name: "Page new", uv: 150, pv: 1 }]
              : previous.map((entry, i) => (i === 3 ? { ...entry, uv: entry.uv + 1 } : entry)),
          );
          flush();
        },
        { scenario: `bar-chart/${update}` },
      );
      assertScenarioBudget(artifact);
    },
  );

  // One <Cell> per sector, each fill a reactive getter: the cells are collected before the sectors are
  // drawn (so they are drawn once), and their props are copied in chunks, so no computation subscribes
  // to every cell (no `HUGE_FAN_IN`).
  it("pie-chart/mount-large-cells stays within its budget", async () => {
    const colors = ["#ff0000", "#00ff00", "#0000ff"];
    const artifact = await captureMount("pie-chart/mount-large-cells", () => (
      <PieChart width={400} height={400}>
        <Tooltip />
        <Pie data={data} dataKey="uv" isAnimationActive={false}>
          <For each={data}>{(_entry, index) => <Cell fill={colors[index() % 3]} />}</For>
        </Pie>
      </PieChart>
    ));
    assertScenarioBudget(artifact);
  });
});

describe("an axis that shows every tick", () => {
  it.each(SIZES)(
    "line-chart/data-update-dense-axis stays within its budget (%i points)",
    async (size) => {
      mockGetBoundingClientRect({ width: 400, height: 400 });
      const [data, setData] = createSignal(makeData(size, 0));
      render(() => (
        <LineChart width={400} height={400} data={data()}>
          <XAxis dataKey="name" interval={0} />
          <YAxis />
          <Line dataKey="uv" isAnimationActive={false} />
        </LineChart>
      ));
      flush();
      const { artifact } = await captureArtifact(
        () => {
          setData(makeData(size, 1));
          flush();
        },
        { scenario: "line-chart/data-update-dense-axis" },
      );
      assertScenarioBudget(artifact);
    },
  );
});

describe(`moving between items of ${LARGE}-point series with an active shape`, () => {
  const data = makeData(LARGE, 0);

  async function captureItemMove(
    scenario: string,
    selector: string,
    chart: () => JSX.Element,
  ): Promise<DiagnosticsArtifact> {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const { container } = render(chart);
    flush();
    const items = container.querySelectorAll(selector);
    const [first, second] = [items[0], items[1]];
    if (first == null || second == null) {
      throw new Error(`no ${selector} rendered`);
    }
    fireEvent.mouseEnter(first);
    flush();
    const { artifact } = await captureArtifact(
      () => {
        fireEvent.mouseLeave(first);
        fireEvent.mouseEnter(second);
        flush();
      },
      { scenario },
    );
    if (scenario === "funnel-chart/mouse-move-large") {
      expect(first.querySelector(".recharts-active-shape")).toBeNull();
      expect(second.querySelector(".recharts-active-shape")).not.toBeNull();
    }
    return artifact;
  }

  it("funnel-chart/mouse-move-large stays within its budget", async () => {
    const artifact = await captureItemMove(
      "funnel-chart/mouse-move-large",
      ".recharts-funnel-trapezoid",
      () => (
        <FunnelChart width={400} height={400}>
          <Tooltip />
          <Funnel
            data={data}
            dataKey="uv"
            activeShape={{ fill: "red" }}
            isAnimationActive={false}
          />
        </FunnelChart>
      ),
    );
    assertScenarioBudget(artifact);
  });

  it("pie-chart/mouse-move-large stays within its budget", async () => {
    const artifact = await captureItemMove(
      "pie-chart/mouse-move-large",
      ".recharts-pie-sector",
      () => (
        <PieChart width={400} height={400}>
          <Tooltip />
          <Pie data={data} dataKey="uv" activeShape={{ fill: "red" }} isAnimationActive={false} />
        </PieChart>
      ),
    );
    assertScenarioBudget(artifact);
  });

  // The selection is written as a draft (`createSelection`): moving the active sector of a 20 000-slice
  // Pie touches two keys, where a returned selection object was reconciled against every slice.
  // 20,000 sectors take about 2 s to mount alone; give the full parallel suite room.
  it("pie-chart/mouse-move-20k stays within its budget", { timeout: 30_000 }, async () => {
    const slices = makeData(20_000, 0);
    const artifact = await captureItemMove(
      "pie-chart/mouse-move-20k",
      ".recharts-pie-sector",
      () => (
        <PieChart width={400} height={400}>
          <Tooltip />
          <Pie data={slices} dataKey="uv" activeShape={{ fill: "red" }} isAnimationActive={false} />
        </PieChart>
      ),
    );
    assertScenarioBudget(artifact);
  });

  it("scatter-chart/mouse-move-large stays within its budget", async () => {
    const artifact = await captureItemMove(
      "scatter-chart/mouse-move-large",
      ".recharts-scatter-symbol",
      () => (
        <ScatterChart width={400} height={400}>
          <XAxis dataKey="uv" type="number" />
          <YAxis dataKey="pv" type="number" />
          <Tooltip />
          <Scatter data={data} activeShape={{ fill: "red" }} isAnimationActive={false} />
        </ScatterChart>
      ),
    );
    assertScenarioBudget(artifact);
  });

  it("bar-chart/mouse-move-large-active-bar stays within its budget", async () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const { container } = render(() => (
      <BarChart width={400} height={400} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Bar dataKey="uv" activeBar={{ fill: "red" }} isAnimationActive={false} />
      </BarChart>
    ));
    flush();
    const wrapper = container.querySelector(".recharts-wrapper");
    if (wrapper == null) {
      throw new Error("chart wrapper not rendered");
    }
    hover(wrapper, FIRST_POINT_X);
    const { artifact } = await captureArtifact(
      () => {
        hover(wrapper, SECOND_POINT_X);
      },
      { scenario: "bar-chart/mouse-move-large-active-bar" },
    );
    assertScenarioBudget(artifact);
  });
});

describe(`one changed label on an axis that shows ${LARGE} ticks`, () => {
  it("line-chart/one-label-update-dense-axis stays within its budget", async () => {
    mockGetBoundingClientRect({ width: 400, height: 400 });
    const initial = makeData(LARGE, 0);
    const [data, setData] = createSignal(initial);
    render(() => (
      <LineChart width={400} height={400} data={data()}>
        <XAxis dataKey="name" interval={0} />
        <YAxis />
        <Line dataKey="uv" dot={false} isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    const { artifact } = await captureArtifact(
      () => {
        setData(initial.map((d, i) => (i === LARGE / 2 ? { ...d, name: "Changed" } : d)));
        flush();
      },
      { scenario: "line-chart/one-label-update-dense-axis" },
    );
    assertScenarioBudget(artifact);
  });
});

describe("moving between active shapes on large charts", () => {
  const data = makeData(LARGE, 0);
  it.each(["radial-bar-chart", "bar-chart"])(
    "%s updates the previous and next shape",
    async (kind) => {
      mockGetBoundingClientRect({ width: 400, height: 400 });
      const radial = kind === "radial-bar-chart";
      const { container } = render(() =>
        radial ? (
          <RadialBarChart width={400} height={400} data={data} innerRadius={10} outerRadius={180}>
            <Tooltip />
            <RadialBar dataKey="uv" isAnimationActive={false} activeShape={{ fill: "red" }} />
          </RadialBarChart>
        ) : (
          <BarChart width={400} height={400} data={data}>
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="uv" isAnimationActive={false} background />
          </BarChart>
        ),
      );
      flush();
      const wrapper = container.querySelector(".recharts-wrapper");
      if (wrapper == null) throw new Error("chart wrapper not rendered");
      const selector = radial
        ? ".recharts-active-shape path"
        : ".recharts-active-bar .recharts-bar-background-rectangle";
      hover(wrapper, FIRST_POINT_X);
      const first = container.querySelector(selector);
      expect(first).toBeInTheDocument();
      const { artifact } = await captureArtifact(() => hover(wrapper, SECOND_POINT_X), {
        scenario: radial
          ? "radial-bar-chart/mouse-move-large"
          : "bar-chart/mouse-move-large-background",
      });
      expect(container.querySelectorAll(selector)).toHaveLength(1);
      expect(container.querySelector(selector)).not.toBe(first);
      assertScenarioBudget(artifact);
    },
  );
});

it("line-chart/resize stays within its budget", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const data = makeData(100, 0);
  const [width, setWidth] = createSignal(400);
  const { container } = render(() => (
    <LineChart width={width()} height={400} data={data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Tooltip />
      <Line dataKey="uv" dot={false} isAnimationActive={false} />
    </LineChart>
  ));
  flush();
  const { artifact } = await captureArtifact(
    () => {
      setWidth(600);
      flush();
    },
    { scenario: "line-chart/resize" },
  );
  expect(container.querySelector(".recharts-surface")).toHaveAttribute("width", "600");
  assertScenarioBudget(artifact);
});

// With 24 series only the Tooltip itself reads the wide payload (WIDE_SCOPE_DEPS).
// ActivePoints subscribes when active dots are enabled again.
it("line-chart/many-disabled-active-dots skips inactive series subscriptions", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const keys = Array.from({ length: 24 }, (_, i) => `line${i}`);
  const data = Array.from({ length: 50 }, (_, i) =>
    Object.fromEntries(keys.map((key, j) => [key, i + j])),
  );
  const [enabled, setEnabled] = createSignal(false);
  const { container } = render(() => (
    <LineChart width={400} height={400} data={data}>
      <Tooltip />
      <For each={keys}>
        {(key) => (
          <Line dataKey={key} dot={false} activeDot={enabled()} isAnimationActive={false} />
        )}
      </For>
    </LineChart>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("chart wrapper not rendered");
  hover(wrapper, FIRST_POINT_X);
  const { artifact } = await captureArtifact(() => hover(wrapper, SECOND_POINT_X), {
    scenario: "line-chart/many-disabled-active-dots",
    attribution: { historyLimit: 2000 },
  });
  expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(0);
  expect(container.querySelectorAll(".recharts-tooltip-item")).toHaveLength(keys.length);
  setEnabled(true);
  flush();
  expect(container.querySelectorAll(".recharts-active-dot")).toHaveLength(keys.length);
  assertScenarioBudget(artifact);
});

it("line-chart/mouse-move-many-series builds the tooltip payload once per move", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const keys = Array.from({ length: 30 }, (_, i) => `line${i}`);
  const data = Array.from({ length: 50 }, (_, i) =>
    Object.fromEntries([["name", `Page ${i}`], ...keys.map((key, j) => [key, i + j])]),
  );
  const { container } = render(() => (
    <LineChart width={400} height={400} data={data}>
      <XAxis dataKey="name" />
      <Tooltip />
      <For each={keys}>{(key) => <Line dataKey={key} dot={false} isAnimationActive={false} />}</For>
    </LineChart>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("chart wrapper not rendered");
  hover(wrapper, FIRST_POINT_X);
  const { artifact } = await captureArtifact(() => hover(wrapper, SECOND_POINT_X), {
    scenario: "line-chart/mouse-move-many-series",
    attribution: { historyLimit: 2000 },
  });
  expect(container.querySelectorAll(".recharts-tooltip-item")).toHaveLength(keys.length);
  assertScenarioBudget(artifact);
});

// Every series reads the active tooltip index: one memo per chart, not per series, so a move costs
// O(series) instead of O(series²) (see `createSharedAppSelector`).
it("bar-chart/mouse-move-many-series shares the active index of its series", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const keys = Array.from({ length: 30 }, (_, i) => `bar${i}`);
  const data = Array.from({ length: 20 }, (_, i) =>
    Object.fromEntries([["name", `Page ${i}`], ...keys.map((key, j) => [key, i + j + 1])]),
  );
  const { container } = render(() => (
    <BarChart width={400} height={400} data={data}>
      <XAxis dataKey="name" />
      <Tooltip />
      <For each={keys}>{(key) => <Bar dataKey={key} isAnimationActive={false} />}</For>
    </BarChart>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("chart wrapper not rendered");
  hover(wrapper, FIRST_POINT_X);
  const { artifact } = await captureArtifact(() => hover(wrapper, SECOND_POINT_X), {
    scenario: "bar-chart/mouse-move-many-series",
    attribution: { historyLimit: 2000 },
  });
  expect(container.querySelectorAll(".recharts-tooltip-item")).toHaveLength(keys.length);
  assertScenarioBudget(artifact);
});

it("line-chart/label-one-value-update updates only the changed label", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const initial = makeData(100, 0);
  const [data, setData] = createSignal(initial);
  const { container } = render(() => (
    <LineChart width={400} height={400} data={data()}>
      <XAxis dataKey="name" />
      <YAxis domain={[0, 1000]} />
      <Line dataKey="uv" label isAnimationActive={false} />
    </LineChart>
  ));
  flush();
  const { artifact } = await captureArtifact(
    () => {
      setData(initial.map((d, i) => (i === 50 ? { ...d, uv: d.uv + 1 } : d)));
      flush();
    },
    { scenario: "line-chart/label-one-value-update", attribution: { historyLimit: 8000 } },
  );
  const texts = container.querySelectorAll(".recharts-label-list text");
  expect(texts).toHaveLength(100);
  expect(texts[50]?.textContent).toBe(String((initial[50]?.uv ?? 0) + 1));
  assertScenarioBudget(artifact);
});

it("radar-chart/one-value-update keeps the angle-axis ticks", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const initial = makeData(100, 0);
  const [data, setData] = createSignal(initial);
  const { container } = render(() => (
    <RadarChart width={400} height={400} data={data()}>
      <PolarAngleAxis dataKey="name" />
      <Radar dataKey="uv" isAnimationActive={false} />
    </RadarChart>
  ));
  flush();
  const tick = container.querySelectorAll(".recharts-polar-angle-axis-tick")[50];
  const { artifact } = await captureArtifact(
    () => {
      setData(initial.map((d, i) => (i === 50 ? { ...d, uv: d.uv + 1 } : d)));
      flush();
    },
    { scenario: "radar-chart/one-value-update", attribution: { historyLimit: 8000 } },
  );
  expect(container.querySelectorAll(".recharts-polar-angle-axis-tick")[50]).toBe(tick);
  assertScenarioBudget(artifact);
});

it("bar-chart/animation-frame updates the paths in place", async () => {
  const data = makeData(100, 0);
  const { container } = render(() => (
    <BarChart width={400} height={400} data={data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Tooltip />
      <Bar dataKey="uv" stackId="a" isAnimationActive />
    </BarChart>
  ));
  flush();
  for (let frame = 0; frame < 12; frame++) {
    vi.advanceTimersByTime(16);
    flush();
  }
  const path = container.querySelector(".recharts-bar-rectangle path");
  const before = path?.getAttribute("d");
  const { artifact } = await captureArtifact(
    () => {
      vi.advanceTimersByTime(16);
      flush();
    },
    { scenario: "bar-chart/animation-frame", attribution: { historyLimit: 2000 } },
  );
  expect(path).toBeInTheDocument();
  expect(path?.getAttribute("d")).not.toBe(before);
  assertScenarioBudget(artifact);
});

it("line-chart/dots-animation-frame keeps the dots in place", async () => {
  const data = makeData(100, 0);
  const { container } = render(() => (
    <LineChart width={400} height={400} data={data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Line dataKey="uv" isAnimationActive />
    </LineChart>
  ));
  flush();
  for (let frame = 0; frame < 12; frame++) {
    vi.advanceTimersByTime(16);
    flush();
  }
  const dot = container.querySelectorAll(".recharts-line-dot")[10];
  const { artifact } = await captureArtifact(
    () => {
      vi.advanceTimersByTime(16);
      flush();
    },
    { scenario: "line-chart/dots-animation-frame", attribution: { historyLimit: 4000 } },
  );
  expect(dot).toBeInTheDocument();
  expect(container.querySelectorAll(".recharts-line-dot")[10]).toBe(dot);
  assertScenarioBudget(artifact);
});

it("line-chart/resize-with-tooltip keeps the active point when resized", async () => {
  mockGetBoundingClientRect({ width: 400, height: 400 });
  const data = makeData(100, 0);
  const [width, setWidth] = createSignal(400);
  const { container } = render(() => (
    <LineChart width={width()} height={400} data={data}>
      <XAxis dataKey="name" />
      <YAxis />
      <Line dataKey="uv" dot={false} isAnimationActive={false} />
      <Tooltip content={(p) => <div class="custom-tooltip">{p.label}</div>} />
    </LineChart>
  ));
  flush();
  const wrapper = container.querySelector(".recharts-wrapper");
  if (wrapper == null) throw new Error("chart wrapper not rendered");
  hover(wrapper, SECOND_POINT_X);
  const label = container.querySelector(".custom-tooltip")?.textContent;
  const x = container.querySelector(".recharts-active-dot circle")?.getAttribute("cx");
  expect(label).toBeTruthy();
  expect(x).toBeTruthy();
  const { artifact } = await captureArtifact(
    () => {
      setWidth(410);
      flush();
    },
    { scenario: "line-chart/resize-with-tooltip" },
  );
  expect(container.querySelector(".recharts-surface")).toHaveAttribute("width", "410");
  expect(container.querySelector(".custom-tooltip")?.textContent).toBe(label);
  const moved = container.querySelector(".recharts-active-dot circle")?.getAttribute("cx");
  expect(Number(moved)).toBeGreaterThan(Number(x));
  assertScenarioBudget(artifact);
});
