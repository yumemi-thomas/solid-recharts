// Ported from recharts 3.11.3 test/component/LabelList.lazy.spec.tsx.
// Harness changes: `rerender` → signals. The mocked selectors read a signal, because a Solid selector
// only runs again when something it read has changed.
import { createSignal, flush, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { Area, ComposedChart, LabelList, Line } from "../../src";
import * as lineSelectors from "../../src/state/selectors/lineSelectors";
import * as areaSelectors from "../../src/state/selectors/areaSelectors";
import type { Props as LabelListProps } from "../../src/component/LabelList";
import { assertNotNull } from "../helper/assertNotNull";
import { mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";

type MockedPoints = { readValue: Mock<() => number>; payload: { value: number } };

describe.each(["Line", "Area"] as const)("%s lazy label entries", (series) => {
  /** A point whose value getter tracks label-entry construction. */
  function createPoints(value: number = 42): MockedPoints {
    return { readValue: vi.fn(() => value), payload: { value } };
  }

  /** Mocks the selected series, and returns a setter that replaces its points. */
  function mockPoints(initial: MockedPoints): (next: MockedPoints) => void {
    // The mock runs inside the selector's tracked read, so the signal read below is tracked.
    const [read, replace] = createSignal(initial);
    const source = { read, replace };
    if (series === "Line") {
      vi.spyOn(lineSelectors, "selectLinePoints").mockImplementation(() => {
        const { readValue, payload } = source.read();
        return [
          {
            x: 100,
            y: 100,
            payload,
            get value() {
              return readValue();
            },
          },
          { x: 200, y: 150, value: 10, payload: { value: 10 } },
        ];
      });
    } else {
      vi.spyOn(areaSelectors, "selectArea").mockImplementation(() => {
        const { readValue, payload } = source.read();
        return {
          points: [
            {
              x: 100,
              y: 100,
              payload,
              get value() {
                return [0, readValue()];
              },
            },
            { x: 200, y: 150, value: [0, 10], payload: { value: 10 } },
          ],
          baseLine: 200,
          isRange: false,
        };
      });
    }
    return (next) => {
      source.replace(next);
    };
  }

  /** Renders either series so the same lazy-label assertions exercise both providers. */
  function TestChart(props: { children?: JSX.Element; label?: boolean }): JSX.Element {
    const label = () => props.label ?? false;
    return (
      <ComposedChart width={400} height={300}>
        <Show
          when={series === "Line"}
          fallback={
            <Area
              dataKey="value"
              isAnimationActive={false}
              dot={false}
              activeDot={false}
              label={label()}
            >
              {props.children}
            </Area>
          }
        >
          <Line
            dataKey="value"
            isAnimationActive={false}
            dot={false}
            activeDot={false}
            label={label()}
          >
            {props.children}
          </Line>
        </Show>
      </ComposedChart>
    );
  }

  function NestedLabels(props: Pick<LabelListProps, "valueAccessor">): JSX.Element {
    return <LabelList valueAccessor={props.valueAccessor} />;
  }

  beforeEach(() => {
    mockGetBoundingClientRect({ width: 400, height: 300 });
  });

  it("does not read label values without a consumer, including after points change", () => {
    const first = createPoints();
    const next = createPoints(84);
    const setPoints = mockPoints(first);
    const { container } = render(() => <TestChart />);
    flush();
    expect(container.querySelector(".recharts-curve")).toBeInTheDocument();
    expect(first.readValue).not.toHaveBeenCalled();

    setPoints(next);
    flush();
    expect(next.readValue).not.toHaveBeenCalled();
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
  });

  it("builds entries when nested consumers mount and shares them across consumers and remounts", () => {
    const mocked = createPoints();
    const { readValue, payload } = mocked;
    mockPoints(mocked);
    const valueAccessor = vi.fn<NonNullable<LabelListProps["valueAccessor"]>>(() => "custom label");
    const [consumers, setConsumers] = createSignal<ReadonlyArray<number>>([]);
    const { container } = render(() => (
      <TestChart>
        <For each={consumers()}>{() => <NestedLabels valueAccessor={valueAccessor} />}</For>
      </TestChart>
    ));
    flush();
    expect(readValue).not.toHaveBeenCalled();

    setConsumers([1, 2]);
    flush();
    expect(readValue).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(4);
    const entry = valueAccessor.mock.calls[0]?.[0];
    assertNotNull(entry);
    expect(entry).toEqual({
      x: 100,
      y: 100,
      width: 0,
      height: 0,
      lowerWidth: 0,
      upperWidth: 0,
      viewBox: { x: 100, y: 100, width: 0, height: 0, lowerWidth: 0, upperWidth: 0 },
      value: series === "Line" ? 42 : [0, 42],
      payload,
      parentViewBox: undefined,
      fill: undefined,
    });
    expect(entry.payload).toBe(payload);
    expect(
      valueAccessor.mock.calls
        .filter(([, index]) => index === 0)
        .every(([received]) => received === entry),
    ).toBe(true);

    setConsumers([]);
    flush();
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
    setConsumers([1, 2]);
    flush();
    expect(container.querySelectorAll(".recharts-label")).toHaveLength(4);
    expect(readValue).toHaveBeenCalledTimes(1);
    expect(
      valueAccessor.mock.calls
        .filter(([, index]) => index === 0)
        .every(([received]) => received === entry),
    ).toBe(true);
  });

  it("refreshes implicit labels when points change", () => {
    const first = createPoints();
    const next = createPoints(84);
    const setPoints = mockPoints(first);
    const { container } = render(() => <TestChart label />);
    flush();
    expect(container.querySelector(".recharts-label")).toHaveTextContent("42");
    expect(first.readValue).toHaveBeenCalledTimes(1);

    setPoints(next);
    flush();
    expect(container.querySelector(".recharts-label")).toHaveTextContent("84");
    expect(next.readValue).toHaveBeenCalledTimes(1);
  });
});
