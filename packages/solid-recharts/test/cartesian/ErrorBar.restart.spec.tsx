// Adding or removing an <ErrorBar> restarts the item animation once, also when the
// axis domain stays the same, as recharts 3.11.3 does (checked against recharts in a
// browser; there is no upstream spec for it).
import { createSignal, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createAnimatedTestCase } from "../helper/createAnimatedTestCase";
import { Bar, BarChart, ErrorBar, Line, LineChart, Scatter, ScatterChart, YAxis } from "../../src";
import { mockGetTotalLength, restoreMockGetTotalLength } from "../helper/mockGetTotalLength";

const data = [
  { x: 1, y: 100, e: 10 },
  { x: 2, y: 300, e: 20 },
  { x: 3, y: 200, e: 30 },
];

type ItemCase = {
  name: string;
  /** How many times `onAnimationStart` has been called after the given number of starts. */
  startCalls: (starts: number) => number;
  Chart: (props: {
    children: JSX.Element;
    onAnimationStart: () => void;
    withErrorBar: boolean;
    domain: [number, number] | undefined;
  }) => JSX.Element;
};

const cases: ReadonlyArray<ItemCase> = [
  {
    name: "Line",
    startCalls: (starts) => starts,
    Chart: (props) => (
      <LineChart data={data} width={300} height={300}>
        <YAxis domain={props.domain} />
        <Line dataKey="y" animationEasing="linear" onAnimationStart={props.onAnimationStart}>
          <Show when={props.withErrorBar}>
            <ErrorBar dataKey="e" isAnimationActive={false} />
          </Show>
        </Line>
        {props.children}
      </LineChart>
    ),
  },
  {
    name: "Bar",
    startCalls: (starts) => starts,
    Chart: (props) => (
      <BarChart data={data} width={300} height={300}>
        <YAxis domain={props.domain} />
        <Bar dataKey="y" animationEasing="linear" onAnimationStart={props.onAnimationStart}>
          <Show when={props.withErrorBar}>
            <ErrorBar dataKey="e" isAnimationActive={false} />
          </Show>
        </Bar>
        {props.children}
      </BarChart>
    ),
  },
  {
    name: "Scatter",
    // A Scatter has no `onAnimationStart`: the restarts are counted by the manager only.
    startCalls: () => 0,
    Chart: (props) => (
      <ScatterChart width={300} height={300}>
        <YAxis dataKey="y" domain={props.domain} />
        <Scatter data={data} dataKey="y" animationEasing="linear">
          <Show when={props.withErrorBar}>
            <ErrorBar dataKey="e" isAnimationActive={false} />
          </Show>
        </Scatter>
        {props.children}
      </ScatterChart>
    ),
  },
];

describe.each(cases)("ErrorBar in a $name", ({ Chart, startCalls }) => {
  beforeAll(() => {
    mockGetTotalLength(100);
  });

  afterAll(() => {
    restoreMockGetTotalLength();
  });

  it.each([
    { domain: undefined, label: "a derived domain" },
    { domain: [0, 1000] satisfies [number, number], label: "a fixed domain" },
  ])(
    "restarts the animation once when added and once when removed, with $label",
    async ({ domain }) => {
      const onAnimationStart = vi.fn();
      const [withErrorBar, setWithErrorBar] = createSignal(false);
      const renderTestCase = createAnimatedTestCase((props) => (
        <Chart onAnimationStart={onAnimationStart} withErrorBar={withErrorBar()} domain={domain}>
          {props.children}
        </Chart>
      ));
      const { animationManager } = renderTestCase();
      await animationManager.completeAnimation();
      expect(onAnimationStart).toHaveBeenCalledTimes(startCalls(1));

      act(() => setWithErrorBar(true));
      expect(animationManager.isAnimating()).toBe(true);
      await animationManager.completeAnimation();
      expect(onAnimationStart).toHaveBeenCalledTimes(startCalls(2));

      act(() => setWithErrorBar(false));
      expect(animationManager.isAnimating()).toBe(true);
      await animationManager.completeAnimation();
      expect(onAnimationStart).toHaveBeenCalledTimes(startCalls(3));
    },
  );
});
