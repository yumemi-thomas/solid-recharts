import { createSignal, flush } from "solid-js";
import { describe, expect, it } from "vitest";
import type { RechartsRootState } from "../../../src/state/store";
import {
  shouldReturnFromInitialState,
  shouldReturnUndefinedOutOfContext,
} from "../../helper/selectorTestHelpers";
import { selectLinePoints } from "../../../src/state/selectors/lineSelectors";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis } from "../../../src";
import { PageData } from "../../_data";
import type { LinePointItem } from "../../../src/cartesian/Line";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";

describe("selectLinePoints", () => {
  const selector = (state: RechartsRootState) => selectLinePoints(state, 0, 0, false, "my-line-id");

  shouldReturnUndefinedOutOfContext(selector);
  shouldReturnFromInitialState(selector, undefined);

  it("should compute the line points geometry in a simple Line chart", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <LineChart width={400} height={400} data={PageData}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="name" />
        <Line dataKey="uv" id="my-line-id" />
        <Tooltip />
        {props.children}
      </LineChart>
    ));

    const expectedLines: ReadonlyArray<LinePointItem> = [
      { payload: { amt: 2400, name: "Page A", pv: 2400, uv: 400 }, value: 400, x: 5, y: 5 },
      { payload: { amt: 2400, name: "Page B", pv: 4567, uv: 300 }, value: 300, x: 83, y: 95 },
      { payload: { amt: 2400, name: "Page C", pv: 1398, uv: 300 }, value: 300, x: 161, y: 95 },
      { payload: { amt: 2400, name: "Page D", pv: 9800, uv: 200 }, value: 200, x: 239, y: 185 },
      {
        payload: { amt: 2400, name: "Page E", pv: 3908, uv: 278 },
        value: 278,
        x: 317,
        y: 114.80000000000001,
      },
      {
        payload: { amt: 2400, name: "Page F", pv: 4800, uv: 189 },
        value: 189,
        x: 395,
        y: 194.90000000000003,
      },
    ];

    const { spy } = renderTestCase(selector);
    expect(spy).toHaveBeenLastCalledWith(expectedLines);
  });

  // https://github.com/recharts/recharts/issues/5625
  it("should call one more time after re-render with different dataKey", () => {
    const [dataKey, setDataKey] = createSignal("uv");
    const renderTestCase = createSelectorTestCase((props) => (
      <LineChart width={400} height={400} data={PageData}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="name" />
        <Line dataKey={dataKey()} id="my-line-id" />
        <Tooltip />
        {props.children}
      </LineChart>
    ));
    const { spy } = renderTestCase(selector);
    const expectedResultBefore: ReadonlyArray<LinePointItem> = [
      {
        payload: {
          amt: 2400,
          name: "Page A",
          pv: 2400,
          uv: 400,
        },
        value: 400,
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
        value: 300,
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
        value: 300,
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
        value: 200,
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
        value: 278,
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
        value: 189,
        x: 395,
        y: 194.90000000000003,
      },
    ];
    expect(spy).toHaveBeenLastCalledWith(expectedResultBefore);
    const callsBefore = spy.mock.calls.length;

    setDataKey("pv");
    flush();

    const expectedResultAfterRerender: ReadonlyArray<LinePointItem> = [
      {
        payload: {
          amt: 2400,
          name: "Page A",
          pv: 2400,
          uv: 400,
        },
        value: 2400,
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
        value: 4567,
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
        value: 1398,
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
        value: 9800,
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
        value: 3908,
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
        value: 4800,
        x: 395,
        y: 192.20000000000002,
      },
    ];
    // One step, straight to the new points: the item animates from the previous ones.
    expect(spy).toHaveBeenCalledTimes(callsBefore + 1);
    expect(spy).toHaveBeenLastCalledWith(expectedResultAfterRerender);
  });
});
