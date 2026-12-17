// Not a recharts port: the diagnostics gate for every chart type.
//
// The global guard (test/setup.ts) captures every test with attribution OFF, so it
// only sees the always-on diagnostics. The engine findings — WIDE_SCOPE_DEPS,
// HUGE_FAN_IN, HUGE_FAN_OUT, UNSTABLE_MEMO_OUTPUT, EFFECT_RELAY_TEAR,
// IMMUTABLE_UPDATE_IN_STORE, … — are only computed with attribution ON. This spec
// drives each chart type through what a user does with it (mount, hover, item hover
// and click, keyboard, Legend hover and toggle, Brush drag, data update / append /
// replace, resize, unmount), at 10 points and at 1,000 to 20,000, plus a run of 100
// resizes, and captures every step on its own with attribution on.
//
// Every step must report no diagnostic. The one exception is EFFECT_RELAY_TEAR on the
// steps listed in budgets.json as `gate/<case>/<step>` (an `allow`, and nothing else):
// the relay of a value derived from props into the store from an effect, one flush
// late, the code left for phase B (ADR-0002, "Diagnostics"). A step without an entry
// allows nothing.
import { describe, it, vi } from "vitest";
import { createSignal, flush, For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { assertBudget, captureArtifact, parseBudgetFile } from "@solidjs/diagnostics";
import { fireEvent, render } from "@solidjs/testing-library";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Brush,
  CartesianGrid,
  Cell,
  ComposedChart,
  ErrorBar,
  Funnel,
  FunnelChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ReferenceArea,
  ReferenceLine,
  Sankey,
  Scatter,
  ScatterChart,
  SunburstChart,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from "../../src";
import type { SankeyData, SunburstData } from "../../src";
import budgetsJson from "./budgets.json";
import { acceptInRunningTest } from "../utils/diagnostics-allowlist";
import { getMockDomRect } from "../helper/mockGetBoundingClientRect";

const budgets = parseBudgetFile(JSON.stringify(budgetsJson));

interface Controls {
  updateOne?: () => void;
  append?: () => void;
  replace?: () => void;
  setWidth?: (width: number) => void;
  toggleHidden?: () => void;
}
interface Harness {
  container: HTMLElement;
  controls: Controls;
}
interface Step {
  name: string;
  run: (harness: Harness) => void;
}
interface GateCase {
  name: string;
  size: number;
  setup: () => { view: () => JSX.Element; controls: Controls };
  steps: Step[];
}

/** Captures one step with attribution on and checks it against its gate entry. */
async function gateStep(scenario: string, run: () => void): Promise<void> {
  const { artifact } = await captureArtifact(run, { scenario, attribution: true });
  const budget = budgets.scenarios[scenario] ?? { allow: [] };
  assertBudget(artifact, budget);
  acceptInRunningTest(budget.allow ?? []);
}

// A Legend gets a legend-sized box (a chart-sized one would take the whole plot area);
// everything else reports the chart size.
function mockLayout(): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.classList.contains("recharts-legend-wrapper")
      ? getMockDomRect({ width: 240, height: 24, right: 240, bottom: 24 })
      : getMockDomRect({ width: 600, height: 400, right: 600, bottom: 400 });
  });
}

async function runCase(gateCase: GateCase): Promise<void> {
  mockLayout();
  const { view, controls } = gateCase.setup();
  const prefix = `gate/${gateCase.name}@${gateCase.size}`;
  let mounted: { container: HTMLElement; unmount: () => void } | undefined;
  await gateStep(`${prefix}/mount`, () => {
    mounted = render(view);
    flush();
  });
  if (mounted == null) throw new Error(`${prefix} did not mount`);
  const harness: Harness = { container: mounted.container, controls };
  for (const step of gateCase.steps) {
    await gateStep(`${prefix}/${step.name}`, () => step.run(harness));
  }
  const { unmount } = mounted;
  await gateStep(`${prefix}/unmount`, () => {
    unmount();
    flush();
  });
}

// ---------------------------------------------------------------- data

interface Datum {
  name: string;
  uv: number;
  pv: number;
  amt: number;
  err: number;
}
const makeRow = (i: number, bump = 0): Datum => ({
  name: `P${i}`,
  uv: 100 + ((i * 37) % 200) + bump,
  pv: 50 + ((i * 13) % 300),
  amt: 20 + (i % 50),
  err: 5 + (i % 7),
});
const makeData = (size: number, bump = 0): Datum[] =>
  Array.from({ length: size }, (_unused, i) => makeRow(i, bump));

/** Table data, a width and a `hide` flag the Legend toggles, with their controls. */
function tableState(size: number) {
  const [data, setData] = createSignal(makeData(size));
  const [width, setWidth] = createSignal(600);
  const [hidden, setHidden] = createSignal(false);
  const toggleHidden = (): void => {
    setHidden((prev) => !prev);
  };
  const controls: Controls = {
    updateOne: () => setData((prev) => prev.map((d, i) => (i === 3 ? { ...d, uv: d.uv + 7 } : d))),
    append: () => setData((prev) => [...prev, makeRow(prev.length, 11)]),
    replace: () => setData(makeData(size, 3)),
    setWidth: (next) => setWidth(next),
    toggleHidden,
  };
  return { data, width, hidden, toggleHidden, controls };
}

function treemapData(leaves: number) {
  const groups = Math.max(1, Math.round(Math.sqrt(leaves)));
  return Array.from({ length: groups }, (_g, g) => ({
    name: `G${g}`,
    children: Array.from({ length: Math.ceil(leaves / groups) }, (_l, l) => ({
      name: `G${g}-L${l}`,
      size: 10 + ((g * 31 + l * 17) % 500),
    })),
  }));
}

function sunburstData(nodes: number): SunburstData {
  const groups = Math.max(1, Math.round(Math.sqrt(nodes)));
  return {
    name: "root",
    children: Array.from({ length: groups }, (_g, g) => ({
      name: `G${g}`,
      children: Array.from({ length: Math.ceil(nodes / groups) }, (_l, l) => ({
        name: `G${g}-L${l}`,
        value: 1 + ((g * 31 + l * 17) % 50),
      })),
    })),
  };
}

function sankeyData(nodes: number, links: number): SankeyData {
  const layers = 5;
  const perLayer = Math.ceil(nodes / layers);
  const out: { source: number; target: number; value: number }[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < links && i < links * 4; i++) {
    const layer = i % (layers - 1);
    const source = layer * perLayer + (i % perLayer);
    const target = (layer + 1) * perLayer + ((i * 7) % perLayer);
    const key = `${source}-${target}`;
    if (source < nodes && target < nodes && !seen.has(key)) {
      seen.add(key);
      out.push({ source, target, value: 1 + (i % 9) });
    }
  }
  return { nodes: Array.from({ length: nodes }, (_n, i) => ({ name: `N${i}` })), links: out };
}

// ---------------------------------------------------------------- steps

/** Fires the throttled (requestAnimationFrame, faked) handlers, then flushes. */
function settle(): void {
  vi.runOnlyPendingTimers();
  flush();
}

function nth(harness: Harness, selector: string, index = 0): Element {
  const element = harness.container.querySelectorAll(selector)[index];
  if (element == null) throw new Error(`no ${selector}[${index}]`);
  return element;
}

function need<T>(value: T | undefined, what: string): T {
  if (value == null) throw new Error(`this case has no ${what} control`);
  return value;
}

const WRAPPER = ".recharts-wrapper";

const hover = (name: string, x: number): Step => ({
  name,
  run: (h) => {
    fireEvent.mouseMove(nth(h, WRAPPER), { clientX: x, clientY: 150 });
    settle();
  },
});
const click: Step = {
  name: "click",
  run: (h) => {
    fireEvent.click(nth(h, WRAPPER), { clientX: 320, clientY: 150 });
    settle();
  },
};
const leave: Step = {
  name: "hover-leave",
  run: (h) => {
    fireEvent.mouseLeave(nth(h, WRAPPER));
    settle();
  },
};
const keyboard: Step = {
  name: "keyboard",
  run: (h) => {
    const surface = h.container.querySelector<SVGSVGElement>(`${WRAPPER} > .recharts-surface`);
    if (surface == null) throw new Error("no chart surface");
    surface.focus();
    flush();
    for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft"]) {
      fireEvent.keyDown(surface, { key });
      flush();
    }
    surface.blur();
    flush();
  },
};
const itemEnter = (selector: string, index = 0): Step => ({
  name: "item-enter",
  run: (h) => {
    fireEvent.mouseEnter(nth(h, selector, index), { clientX: 200, clientY: 150 });
    settle();
  },
});
const itemMove = (selector: string, from = 0, to = 1): Step => ({
  name: "item-move",
  run: (h) => {
    fireEvent.mouseLeave(nth(h, selector, from));
    fireEvent.mouseEnter(nth(h, selector, to), { clientX: 210, clientY: 150 });
    settle();
  },
});
const itemClick = (selector: string, index = 1): Step => ({
  name: "item-click",
  run: (h) => {
    fireEvent.click(nth(h, selector, index));
    settle();
  },
});
const itemLeave = (selector: string, index = 1): Step => ({
  name: "item-leave",
  run: (h) => {
    fireEvent.mouseLeave(nth(h, selector, index));
    settle();
  },
});
const itemSteps = (selector: string, from = 0, to = 1): Step[] => [
  itemEnter(selector, from),
  itemMove(selector, from, to),
  itemClick(selector, to),
  itemLeave(selector, to),
];
const legendHover: Step = {
  name: "legend-hover",
  run: (h) => {
    const item = nth(h, ".recharts-legend-item");
    fireEvent.mouseEnter(item);
    flush();
    fireEvent.mouseLeave(item);
    flush();
  },
};
/** Clicks the first Legend item twice; the chart's Legend `onClick` toggles `hide`. */
const legendToggle: Step = {
  name: "legend-toggle",
  run: (h) => {
    for (let i = 0; i < 2; i++) {
      fireEvent.click(nth(h, ".recharts-legend-item"));
      flush();
    }
  },
};
function pageXEvent(type: string, pageX: number): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "pageX", { value: pageX });
  return event;
}
const brushDrag: Step = {
  name: "brush-drag",
  run: (h) => {
    const traveller = nth(h, ".recharts-brush-traveller");
    traveller.dispatchEvent(pageXEvent("mousedown", 80));
    flush();
    for (const x of [120, 160, 200]) {
      window.dispatchEvent(pageXEvent("mousemove", x));
      settle();
    }
    window.dispatchEvent(pageXEvent("mouseup", 200));
    flush();
  },
};
const control = (name: string, pick: (c: Controls) => (() => void) | undefined): Step => ({
  name,
  run: (h) => {
    need(pick(h.controls), name)();
    settle();
  },
});
/**
 * Hides the item and shows it again. For a Funnel, whose Legend items go away with it (recharts
 * renders no legend payload for a hidden Funnel, Funnel.tsx:746-756), so a Legend click cannot
 * bring it back.
 */
const hideToggle: Step = {
  name: "hide-toggle",
  run: (h) => {
    const toggle = need(h.controls.toggleHidden, "hide");
    toggle();
    flush();
    toggle();
    flush();
  },
};
const updateOne = control("data-update-one", (c) => c.updateOne);
const append = control("data-append", (c) => c.append);
const replace = control("data-replace", (c) => c.replace);
const resizeRun = (count: number): Step => ({
  name: count === 1 ? "resize" : `resize-x${count}`,
  run: (h) => {
    const setWidth = need(h.controls.setWidth, "width");
    for (let i = 1; i <= count; i++) {
      setWidth(600 + (i % 2 === 0 ? -1 : 1) * 7 * i);
      flush();
    }
  },
});
const resize = resizeRun(1);
const animationFrames: Step = {
  name: "animation-frames",
  run: () => {
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(16);
      flush();
    }
    vi.advanceTimersByTime(3000);
    flush();
  },
};

const DATA_STEPS = [updateOne, append, replace];
const POINTER_STEPS = [hover("hover-enter", 200), hover("hover-move", 320), click, leave, keyboard];

// ---------------------------------------------------------------- cartesian

type CartesianKind = "line" | "area" | "bar" | "composed";

interface CartesianOptions {
  /** Grid, Legend, reference line and area, Brush, labels, error bars, cells, dots. */
  full: boolean;
  animated?: boolean;
}

function cartesianCase(
  kind: CartesianKind,
  size: number,
  options: CartesianOptions,
  steps: Step[],
): GateCase {
  return {
    name: `${kind}${options.full ? "/full" : options.animated ? "/animated" : "/plain"}`,
    size,
    steps,
    setup: () => {
      const state = tableState(size);
      const anim = options.animated ?? false;
      const full = options.full;
      const children = (): JSX.Element => (
        <>
          <XAxis dataKey="name" />
          <YAxis />
          <Tooltip />
          {full ? <CartesianGrid strokeDasharray="3 3" /> : null}
          {full ? <Legend onClick={state.toggleHidden} /> : null}
          {full ? <ReferenceLine y={150} stroke="red" label="ref" /> : null}
          {full ? <ReferenceArea x1="P1" x2="P3" y1={100} y2={200} /> : null}
          {full ? <Brush dataKey="name" height={30} /> : null}
        </>
      );
      const line = (): JSX.Element => (
        <Line dataKey="uv" hide={state.hidden()} dot={full} isAnimationActive={anim}>
          {full ? <ErrorBar dataKey="err" /> : null}
          {full ? <LabelList dataKey="uv" position="top" /> : null}
        </Line>
      );
      const area = (): JSX.Element => (
        <Area dataKey="amt" hide={state.hidden()} dot={full} isAnimationActive={anim}>
          {full ? <LabelList dataKey="amt" position="top" /> : null}
        </Area>
      );
      const bar = (): JSX.Element => (
        <Bar
          dataKey="pv"
          hide={state.hidden()}
          activeBar={{ fill: "red" }}
          isAnimationActive={anim}
        >
          {full ? <ErrorBar dataKey="err" /> : null}
          {full ? <LabelList dataKey="pv" position="top" /> : null}
          {full ? (
            <For each={state.data()}>
              {(_row, i) => <Cell fill={i() % 2 === 0 ? "#8884d8" : "#82ca9d"} />}
            </For>
          ) : null}
        </Bar>
      );
      const view = (): JSX.Element => {
        if (kind === "line") {
          return (
            <LineChart width={state.width()} height={400} data={state.data()}>
              {children()}
              {line()}
            </LineChart>
          );
        }
        if (kind === "area") {
          return (
            <AreaChart width={state.width()} height={400} data={state.data()}>
              {children()}
              {area()}
            </AreaChart>
          );
        }
        if (kind === "bar") {
          return (
            <BarChart width={state.width()} height={400} data={state.data()}>
              {children()}
              {bar()}
            </BarChart>
          );
        }
        return (
          <ComposedChart width={state.width()} height={400} data={state.data()}>
            {children()}
            {area()}
            {bar()}
            {line()}
          </ComposedChart>
        );
      };
      return { view, controls: state.controls };
    },
  };
}

const FULL_CARTESIAN_STEPS = [
  ...POINTER_STEPS,
  legendHover,
  legendToggle,
  brushDrag,
  ...DATA_STEPS,
  resize,
];
const LARGE_STEPS = [
  hover("hover-enter", 200),
  hover("hover-move", 320),
  leave,
  ...DATA_STEPS,
  resize,
];

// ---------------------------------------------------------------- the other charts

function scatterCase(size: number): GateCase {
  const small = size <= 100;
  return {
    name: "scatter",
    size,
    steps: [
      ...itemSteps(".recharts-scatter-symbol"),
      ...POINTER_STEPS,
      legendHover,
      legendToggle,
      ...DATA_STEPS,
      resize,
    ],
    setup: () => {
      const state = tableState(size);
      const view = (): JSX.Element => (
        <ScatterChart width={state.width()} height={400}>
          <XAxis dataKey="pv" type="number" />
          <YAxis dataKey="uv" type="number" />
          <Tooltip />
          <Legend onClick={state.toggleHidden} />
          <ReferenceLine y={150} />
          <ReferenceArea x1={100} x2={200} />
          <Scatter
            name="points"
            data={state.data()}
            hide={state.hidden()}
            activeShape={{ fill: "red" }}
            isAnimationActive={false}
          >
            <ErrorBar dataKey="err" direction="y" />
            {small ? <LabelList dataKey="uv" /> : null}
            {small ? (
              <For each={state.data()}>{(_row, i) => <Cell fill={i() % 2 ? "red" : "blue"} />}</For>
            ) : null}
          </Scatter>
        </ScatterChart>
      );
      return { view, controls: state.controls };
    },
  };
}

function pieCase(size: number): GateCase {
  const small = size <= 100;
  return {
    name: "pie",
    size,
    steps: [
      ...itemSteps(".recharts-pie-sector"),
      keyboard,
      legendHover,
      legendToggle,
      ...DATA_STEPS,
      resize,
    ],
    setup: () => {
      const state = tableState(size);
      const view = (): JSX.Element => (
        <PieChart width={state.width()} height={400}>
          <Tooltip />
          <Legend onClick={state.toggleHidden} />
          <Pie
            data={state.data()}
            dataKey="uv"
            nameKey="name"
            hide={state.hidden()}
            activeShape={{ fill: "red" }}
            label={small}
            isAnimationActive={false}
          >
            {small ? (
              <For each={state.data()}>{(_row, i) => <Cell fill={i() % 2 ? "red" : "blue"} />}</For>
            ) : null}
            {small ? <LabelList dataKey="name" /> : null}
          </Pie>
        </PieChart>
      );
      return { view, controls: state.controls };
    },
  };
}

function radarCase(size: number): GateCase {
  return {
    name: "radar",
    size,
    steps: [...POINTER_STEPS, legendHover, legendToggle, ...DATA_STEPS, resize],
    setup: () => {
      const state = tableState(size);
      const view = (): JSX.Element => (
        <RadarChart width={state.width()} height={400} data={state.data()}>
          <PolarGrid />
          <PolarAngleAxis dataKey="name" />
          <PolarRadiusAxis />
          <Tooltip />
          <Legend onClick={state.toggleHidden} />
          <Radar dataKey="uv" hide={state.hidden()} dot={size <= 100} isAnimationActive={false} />
          <Radar dataKey="pv" isAnimationActive={false} />
        </RadarChart>
      );
      return { view, controls: state.controls };
    },
  };
}

function radialBarCase(size: number): GateCase {
  return {
    name: "radialbar",
    size,
    steps: [...POINTER_STEPS, legendHover, legendToggle, ...DATA_STEPS, resize],
    setup: () => {
      const state = tableState(size);
      const view = (): JSX.Element => (
        <RadialBarChart
          width={state.width()}
          height={400}
          data={state.data()}
          innerRadius={10}
          outerRadius={180}
        >
          <Tooltip />
          <Legend onClick={state.toggleHidden} />
          <RadialBar
            dataKey="uv"
            hide={state.hidden()}
            background
            activeShape={{ fill: "red" }}
            isAnimationActive={false}
          >
            {size <= 100 ? <LabelList dataKey="uv" /> : null}
          </RadialBar>
        </RadialBarChart>
      );
      return { view, controls: state.controls };
    },
  };
}

function funnelCase(size: number): GateCase {
  return {
    name: "funnel",
    size,
    steps: [
      ...itemSteps(".recharts-funnel-trapezoid"),
      legendHover,
      hideToggle,
      ...DATA_STEPS,
      resize,
    ],
    setup: () => {
      const state = tableState(size);
      const view = (): JSX.Element => (
        <FunnelChart width={state.width()} height={400}>
          <Tooltip />
          <Legend onClick={state.toggleHidden} />
          <Funnel
            data={state.data()}
            dataKey="uv"
            nameKey="name"
            hide={state.hidden()}
            activeShape={{ fill: "red" }}
            isAnimationActive={false}
          >
            <LabelList dataKey="name" position="right" />
          </Funnel>
        </FunnelChart>
      );
      return { view, controls: state.controls };
    },
  };
}

function treemapCase(size: number): GateCase {
  const cell = ".recharts-treemap-depth-2 .recharts-rectangle";
  return {
    name: "treemap",
    size,
    steps: [...itemSteps(cell), replace, resize],
    setup: () => {
      const [data, setData] = createSignal(treemapData(size));
      const [width, setWidth] = createSignal(600);
      const view = (): JSX.Element => (
        <Treemap
          width={width()}
          height={400}
          data={data()}
          dataKey="size"
          isAnimationActive={false}
        >
          <Tooltip />
        </Treemap>
      );
      const controls: Controls = {
        replace: () => setData(treemapData(size + 1)),
        setWidth: (next) => setWidth(next),
      };
      return { view, controls };
    },
  };
}

function sunburstCase(size: number): GateCase {
  return {
    name: "sunburst",
    size,
    steps: [...itemSteps(".recharts-sector", 2, 3), replace],
    setup: () => {
      const [data, setData] = createSignal(sunburstData(size));
      const view = (): JSX.Element => (
        <SunburstChart width={600} height={400} data={data()}>
          <Tooltip />
        </SunburstChart>
      );
      return { view, controls: { replace: () => setData(sunburstData(size + 1)) } };
    },
  };
}

function sankeyCase(nodes: number, links: number): GateCase {
  return {
    name: "sankey",
    size: links,
    steps: [
      ...itemSteps(".recharts-sankey-link"),
      { ...itemEnter(".recharts-sankey-node", 1), name: "node-enter" },
      replace,
      resize,
    ],
    setup: () => {
      const [data, setData] = createSignal(sankeyData(nodes, links));
      const [width, setWidth] = createSignal(600);
      const view = (): JSX.Element => (
        <Sankey width={width()} height={400} data={data()}>
          <Tooltip />
        </Sankey>
      );
      const controls: Controls = {
        replace: () => setData(sankeyData(nodes + 1, links)),
        setWidth: (next) => setWidth(next),
      };
      return { view, controls };
    },
  };
}

function syncCase(size: number): GateCase {
  return {
    name: "sync",
    size,
    steps: [hover("hover-enter", 200), hover("hover-move", 320), leave, brushDrag, updateOne],
    setup: () => {
      const state = tableState(size);
      const view = (): JSX.Element => (
        <div>
          <LineChart width={600} height={300} data={state.data()} syncId="gate-sync">
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Line dataKey="uv" dot={false} isAnimationActive={false} />
            <Brush dataKey="name" />
          </LineChart>
          <BarChart width={600} height={300} data={state.data()} syncId="gate-sync">
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="pv" isAnimationActive={false} />
          </BarChart>
        </div>
      );
      return { view, controls: state.controls };
    },
  };
}

// ---------------------------------------------------------------- the gate

const SMALL = 10;
const CASES: GateCase[] = [
  cartesianCase("line", SMALL, { full: true }, FULL_CARTESIAN_STEPS),
  cartesianCase("area", SMALL, { full: true }, FULL_CARTESIAN_STEPS),
  cartesianCase("bar", SMALL, { full: true }, FULL_CARTESIAN_STEPS),
  cartesianCase("composed", SMALL, { full: true }, FULL_CARTESIAN_STEPS),
  cartesianCase("bar", SMALL, { full: false, animated: true }, [
    animationFrames,
    updateOne,
    animationFrames,
  ]),
  scatterCase(SMALL),
  pieCase(SMALL),
  radarCase(SMALL),
  radialBarCase(SMALL),
  funnelCase(SMALL),
  treemapCase(SMALL),
  sunburstCase(SMALL),
  sankeyCase(10, 12),
  syncCase(SMALL),
  // Large data.
  cartesianCase("line", 20_000, { full: false }, LARGE_STEPS),
  cartesianCase("area", 10_000, { full: false }, LARGE_STEPS),
  cartesianCase("bar", 5_000, { full: false }, LARGE_STEPS),
  cartesianCase("composed", 1_000, { full: true }, FULL_CARTESIAN_STEPS),
  scatterCase(1_000),
  pieCase(1_000),
  radarCase(1_000),
  radialBarCase(1_000),
  funnelCase(1_000),
  treemapCase(1_000),
  sunburstCase(1_000),
  sankeyCase(200, 1_000),
  // A window being resized: 100 sizes in a row.
  cartesianCase("line", 100, { full: true }, [resizeRun(100)]),
];

describe("diagnostics gate: every chart type, attribution on", () => {
  for (const gateCase of CASES) {
    it(`${gateCase.name}@${gateCase.size}`, { timeout: 120_000 }, async () => {
      await runCase(gateCase);
    });
  }
});
