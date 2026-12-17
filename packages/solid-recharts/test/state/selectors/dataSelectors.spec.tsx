import { createEffect, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Area, BarChart, Brush, ComposedChart, Line, Scatter } from "../../../src";
import {
  selectChartDataAndAlwaysIgnoreIndexes,
  selectChartDataSliceIgnoringIndexes,
  selectChartDataSliceWithIndexes,
  selectChartDataWithIndexes,
  selectChartDataWithIndexesIfNotInPanoramaPosition3,
  selectChartDataWithIndexesIfNotInPanoramaPosition4,
} from "../../../src/state/selectors/dataSelectors";
import type { ChartDataState } from "../../../src/state/chartDataSlice";
import { createSelector } from "../../../src/state/createSelector";
import { createRechartsStore, type RechartsRootState } from "../../../src/state/store";
import { PageData, pageData } from "../../_data";
import {
  shouldReturnFromInitialState,
  shouldReturnUndefinedOutOfContext,
  useAppSelectorWithStableTest,
} from "../../helper/selectorTestHelpers";
import { expectLastCalledWith } from "../../helper/expectLastCalledWith";
import { render } from "@solidjs/testing-library";

// Ported from recharts 3.8.1 test/state/selectors/dataSelectors.spec.tsx.

// The store hands out its own objects, so identity is compared with what the store returns.
describe("selectChartDataAndAlwaysIgnoreIndexes", () => {
  it("keeps full-history results stable across brush updates while updating the selected slice", () => {
    const store = createRechartsStore();
    const data = Array.from({ length: 30 }, (_, value) => ({ value }));
    const computedData = { nodes: [] };
    store.actions.chartData.setChartData(data);
    flush();
    store.actions.chartData.setComputedData(computedData);
    flush();
    const initial = selectChartDataAndAlwaysIgnoreIndexes(store.state);
    const fullSlice = selectChartDataSliceIgnoringIndexes(store.state);
    const combiner = vi.fn((state: ChartDataState) => state.chartData);
    const downstream = createSelector(
      [(state: RechartsRootState) => selectChartDataAndAlwaysIgnoreIndexes(state)],
      combiner,
    );
    downstream(store.state);

    for (let startIndex = 1; startIndex <= 20; startIndex++) {
      store.actions.chartData.setDataStartEndIndexes({ startIndex, endIndex: 28 });
      flush();
      downstream(store.state);
    }

    const state = store.state;
    expect(selectChartDataSliceWithIndexes(state)).toEqual(data.slice(20, 29));
    expect(selectChartDataWithIndexesIfNotInPanoramaPosition3(state, undefined, false)).toBe(
      selectChartDataWithIndexes(state),
    );
    expect(
      selectChartDataWithIndexesIfNotInPanoramaPosition4(state, undefined, undefined, false),
    ).toBe(selectChartDataWithIndexes(state));
    expect(combiner).toHaveBeenCalledTimes(1);
    expect(selectChartDataAndAlwaysIgnoreIndexes(state)).toBe(initial);
    expect(selectChartDataSliceIgnoringIndexes(state)).toBe(fullSlice);
    expect(selectChartDataWithIndexesIfNotInPanoramaPosition3(state, undefined, true)).toBe(
      initial,
    );
    expect(
      selectChartDataWithIndexesIfNotInPanoramaPosition4(state, undefined, undefined, true),
    ).toBe(initial);
    expect(initial).toEqual({ chartData: data, computedData, dataStartIndex: 0, dataEndIndex: 29 });
  });

  it("updates when chart data is replaced, including a replacement of the same length", () => {
    const store = createRechartsStore();
    const data = [{ value: 1 }, { value: 2 }];
    store.actions.chartData.setChartData(data);
    flush();
    const initial = selectChartDataAndAlwaysIgnoreIndexes(store.state);
    const replacement = [{ value: 3 }, { value: 4 }];
    store.actions.chartData.setChartData(replacement);
    flush();
    const next = selectChartDataAndAlwaysIgnoreIndexes(store.state);
    expect(next).not.toBe(initial);
    expect(next.chartData).toBe(store.state.chartData.chartData);
    expect(next.chartData).toEqual(replacement);
    expect(next.dataEndIndex).toBe(1);

    store.actions.chartData.setChartData([replacement[0]]);
    flush();
    expect(selectChartDataAndAlwaysIgnoreIndexes(store.state).dataEndIndex).toBe(0);
  });

  it("updates when computed data changes without changing chart data", () => {
    const store = createRechartsStore();
    store.actions.chartData.setChartData([{ value: 1 }]);
    flush();
    const initial = selectChartDataAndAlwaysIgnoreIndexes(store.state);
    const computedData = { nodes: [{ value: 2 }] };
    store.actions.chartData.setComputedData(computedData);
    flush();
    const next = selectChartDataAndAlwaysIgnoreIndexes(store.state);
    expect(next).not.toBe(initial);
    expect(next.chartData).toBe(initial.chartData);
    expect(next.computedData).toBe(store.state.chartData.computedData);
    expect(next.computedData).toEqual(computedData);

    store.actions.chartData.setComputedData(undefined);
    flush();
    expect(selectChartDataAndAlwaysIgnoreIndexes(store.state).computedData).toBeUndefined();
  });

  it("preserves the existing full-range bounds for missing and empty data", () => {
    const store = createRechartsStore();
    expect(selectChartDataAndAlwaysIgnoreIndexes(store.state)).toEqual({
      chartData: undefined,
      computedData: undefined,
      dataStartIndex: 0,
      dataEndIndex: 0,
    });
    store.actions.chartData.setChartData([]);
    flush();
    expect(selectChartDataAndAlwaysIgnoreIndexes(store.state)).toEqual({
      chartData: [],
      computedData: undefined,
      dataStartIndex: 0,
      dataEndIndex: -1,
    });
    store.actions.chartData.setChartData(undefined);
    flush();
    expect(selectChartDataAndAlwaysIgnoreIndexes(store.state).dataEndIndex).toBe(0);
  });
});

describe("selectChartDataWithIndexes", () => {
  shouldReturnUndefinedOutOfContext(selectChartDataWithIndexes);
  shouldReturnFromInitialState(selectChartDataWithIndexes, {
    chartData: undefined,
    dataEndIndex: 0,
    dataStartIndex: 0,
    computedData: undefined,
  });

  it("should return undefined in an empty chart", () => {
    const spy = vi.fn();
    const Comp = (): null => {
      const tooltipData = useAppSelectorWithStableTest(selectChartDataWithIndexes);
      createEffect(
        () => tooltipData(),
        (value) => spy(value),
      );
      return null;
    };
    render(() => (
      <BarChart width={100} height={100}>
        <Comp />
      </BarChart>
    ));
    flush();
    const expected: ChartDataState = {
      chartData: undefined,
      dataEndIndex: 0,
      dataStartIndex: 0,
      computedData: undefined,
    };
    expect(spy).toHaveBeenCalledTimes(1);
    expectLastCalledWith(spy, expected);
  });

  it("should return none of the data defined on graphical items", () => {
    const spy = vi.fn();
    const Comp = (): null => {
      const tooltipData = useAppSelectorWithStableTest(selectChartDataWithIndexes);
      createEffect(
        () => tooltipData(),
        (value) => spy(value),
      );
      return null;
    };
    const data1 = [{ x: 1 }, { x: 2 }, { x: 3 }];
    const data2 = [{ x: 10 }, { x: 20 }, { x: 30 }];
    render(() => (
      <ComposedChart data={PageData} width={100} height={100}>
        <Area dataKey="x" data={data1} />
        <Area dataKey="x" data={data2} />
        <Line data={[4, 5, 6]} />
        <Line data={[40, 50, 60]} />
        <Scatter data={[7, 8, 9]} />
        <Scatter data={[70, 80, 90]} />
        <Comp />
      </ComposedChart>
    ));
    flush();
    const expected: ChartDataState = {
      chartData: PageData,
      dataStartIndex: 0,
      dataEndIndex: 5,
      computedData: undefined,
    };
    expectLastCalledWith(spy, expected);
  });

  it("should return all data defined on the root chart element, and set default endIndex based on the data length", () => {
    const spy = vi.fn();
    const Comp = (): null => {
      const tooltipData = useAppSelectorWithStableTest(selectChartDataWithIndexes);
      createEffect(
        () => tooltipData(),
        (value) => spy(value),
      );
      return null;
    };
    render(() => (
      <BarChart data={PageData} width={100} height={100}>
        <Comp />
      </BarChart>
    ));
    flush();
    expect(pageData.length).toBeGreaterThan(1);
    const expected: ChartDataState = {
      chartData: PageData,
      dataEndIndex: PageData.length - 1,
      dataStartIndex: 0,
      computedData: undefined,
    };
    expectLastCalledWith(spy, expected);
  });

  it("should return indexes from Brush element", () => {
    const spy = vi.fn();
    const Comp = (): null => {
      const tooltipData = useAppSelectorWithStableTest(selectChartDataWithIndexes);
      createEffect(
        () => tooltipData(),
        (value) => spy(value),
      );
      return null;
    };
    render(() => (
      <BarChart data={PageData} width={100} height={100}>
        <Brush startIndex={3} endIndex={4} />
        <Comp />
      </BarChart>
    ));
    flush();
    const expected: ChartDataState = {
      chartData: PageData,
      dataEndIndex: 4,
      dataStartIndex: 3,
      computedData: undefined,
    };
    expectLastCalledWith(spy, expected);
  });
});
