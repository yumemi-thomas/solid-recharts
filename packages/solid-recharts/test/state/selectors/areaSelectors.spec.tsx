import { createSignal, flush } from "solid-js";
import { describe, expect, it } from "vitest";
import type { RechartsRootState } from "../../../src/state/store";
import { selectArea } from "../../../src/state/selectors/areaSelectors";
import type { ComputedArea } from "../../../src/cartesian/Area";
import {
  shouldReturnFromInitialState,
  shouldReturnUndefinedOutOfContext,
} from "../../helper/selectorTestHelpers";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { Area, AreaChart, XAxis } from "../../../src";
import { PageData } from "../../_data";

describe("selectArea", () => {
  const selector = (state: RechartsRootState) => selectArea(state, "area-0", false);

  shouldReturnUndefinedOutOfContext(selector);
  shouldReturnFromInitialState(selector, undefined);

  it("should compute points, baseLine and inRange for a simple Area chart", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <AreaChart width={400} height={400} data={PageData}>
        <XAxis dataKey="name" />
        <Area dataKey="uv" id="area-0" />
        {props.children}
      </AreaChart>
    ));

    const expectedResult: ComputedArea = {
      baseLine: 365,
      isRange: false,
      points: [
        { payload: { amt: 2400, name: "Page A", pv: 2400, uv: 400 }, value: [0, 400], x: 5, y: 5 },
        {
          payload: { amt: 2400, name: "Page B", pv: 4567, uv: 300 },
          value: [0, 300],
          x: 83,
          y: 95,
        },
        {
          payload: { amt: 2400, name: "Page C", pv: 1398, uv: 300 },
          value: [0, 300],
          x: 161,
          y: 95,
        },
        {
          payload: { amt: 2400, name: "Page D", pv: 9800, uv: 200 },
          value: [0, 200],
          x: 239,
          y: 185,
        },
        {
          payload: { amt: 2400, name: "Page E", pv: 3908, uv: 278 },
          value: [0, 278],
          x: 317,
          y: 114.80000000000001,
        },
        {
          payload: { amt: 2400, name: "Page F", pv: 4800, uv: 189 },
          value: [0, 189],
          x: 395,
          y: 194.90000000000003,
        },
      ],
    };

    const { spy } = renderTestCase(selector);
    expect(spy).toHaveBeenLastCalledWith(expectedResult);
  });

  // https://github.com/recharts/recharts/issues/5625
  it("should select one more time after re-render with different dataKey", () => {
    const [dataKey, setDataKey] = createSignal("uv");
    const renderTestCase = createSelectorTestCase((props) => (
      <AreaChart width={400} height={400} data={PageData}>
        <XAxis dataKey="name" />
        <Area dataKey={dataKey()} id="area-0" />
        {props.children}
      </AreaChart>
    ));
    const { spy } = renderTestCase(selector);
    const expectedResultBefore: ComputedArea = {
      baseLine: 365,
      isRange: false,
      points: [
        {
          payload: {
            amt: 2400,
            name: "Page A",
            pv: 2400,
            uv: 400,
          },
          value: [0, 400],
          x: 5,
          y: 5,
        },
        {
          payload: {
            amt: 2400,
            name: "Page B",
            pv: 4567,
            uv: 300,
          },
          value: [0, 300],
          x: 83,
          y: 95,
        },
        {
          payload: {
            amt: 2400,
            name: "Page C",
            pv: 1398,
            uv: 300,
          },
          value: [0, 300],
          x: 161,
          y: 95,
        },
        {
          payload: {
            amt: 2400,
            name: "Page D",
            pv: 9800,
            uv: 200,
          },
          value: [0, 200],
          x: 239,
          y: 185,
        },
        {
          payload: {
            amt: 2400,
            name: "Page E",
            pv: 3908,
            uv: 278,
          },
          value: [0, 278],
          x: 317,
          y: 114.80000000000001,
        },
        {
          payload: {
            amt: 2400,
            name: "Page F",
            pv: 4800,
            uv: 189,
          },
          value: [0, 189],
          x: 395,
          y: 194.90000000000003,
        },
      ],
    };
    expect(spy).toHaveBeenLastCalledWith(expectedResultBefore);
    const callsBefore = spy.mock.calls.length;

    setDataKey("pv");
    flush();

    const expectedResultAfterRerender: ComputedArea = {
      baseLine: 365,
      isRange: false,
      points: [
        {
          payload: {
            amt: 2400,
            name: "Page A",
            pv: 2400,
            uv: 400,
          },
          value: [0, 2400],
          x: 5,
          y: 278.59999999999997,
        },
        {
          payload: {
            amt: 2400,
            name: "Page B",
            pv: 4567,
            uv: 300,
          },
          value: [0, 4567],
          x: 83,
          y: 200.588,
        },
        {
          payload: {
            amt: 2400,
            name: "Page C",
            pv: 1398,
            uv: 300,
          },
          value: [0, 1398],
          x: 161,
          y: 314.672,
        },
        {
          payload: {
            amt: 2400,
            name: "Page D",
            pv: 9800,
            uv: 200,
          },
          value: [0, 9800],
          x: 239,
          y: 12.200000000000006,
        },
        {
          payload: {
            amt: 2400,
            name: "Page E",
            pv: 3908,
            uv: 278,
          },
          value: [0, 3908],
          x: 317,
          y: 224.31199999999998,
        },
        {
          payload: {
            amt: 2400,
            name: "Page F",
            pv: 4800,
            uv: 189,
          },
          value: [0, 4800],
          x: 395,
          y: 192.20000000000002,
        },
      ],
    };
    // One step, straight to the new points: the item animates from the previous ones.
    expect(spy).toHaveBeenCalledTimes(callsBefore + 1);
    expect(spy).toHaveBeenLastCalledWith(expectedResultAfterRerender);
  });
});
