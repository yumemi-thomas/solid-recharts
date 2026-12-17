import { describe, expect, it } from "vitest";
import { selectScatterPoints } from "../../../src/state/selectors/scatterSelectors";
import { Pie, PieChart, Scatter, ScatterChart } from "../../../src";
import {
  shouldReturnFromInitialState,
  shouldReturnUndefinedOutOfContext,
} from "../../helper/selectorTestHelpers";
import type { RechartsRootState } from "../../../src/state/store";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { expectLastCalledWith } from "../../helper/expectLastCalledWith";

/*
 * Ported from recharts 3.8.1 test/state/selectors/scatterSelectors.spec.tsx.
 * The "computed scatter points" golden test depends on the storybook `pageData`
 * dataset (not available here) and is omitted. Ported: the pure value assertions
 * and the "chart that does not support Scatter → undefined" guard.
 * Note: this port's selectScatterPoints signature is
 * (state, xAxisId, yAxisId, zAxisId, id, isPanorama, cells?).
 */

describe("selectScatterPoints", () => {
  const selector = (state: RechartsRootState) =>
    selectScatterPoints(state, 0, 0, 0, "scatter-id", false);

  shouldReturnUndefinedOutOfContext(selector);
  shouldReturnFromInitialState(selector, undefined);

  describe("in a chart that does not support Scatter", () => {
    const renderTestCase = createSelectorTestCase((props) => (
      <PieChart width={100} height={200}>
        <Pie
          data={[{ uv: 1 }]}
          dataKey="uv"
          isAnimationActive={false}
          cx="50%"
          cy="50%"
          outerRadius={80}
        />
        {props.children}
      </PieChart>
    ));

    it("should return undefined", () => {
      const { spy } = renderTestCase(selector);
      expect(spy).toHaveBeenCalledWith(undefined);
    });
  });
});

describe("data entry id", () => {
  const renderTestCase = createSelectorTestCase((props) => (
    <ScatterChart width={400} height={400}>
      <Scatter
        id="scatter-id"
        dataKey="y"
        data={[
          { x: 10, y: 20, id: "my-point" },
          { x: 20, y: 30 },
        ]}
        isAnimationActive={false}
      />
      {props.children}
    </ScatterChart>
  ));

  it("keeps the entry id in the tooltip payload but off the point itself", () => {
    const selector = (state: RechartsRootState) =>
      selectScatterPoints(state, 0, 0, 0, "scatter-id", false);
    const { spy } = renderTestCase(selector);
    expectLastCalledWith(
      spy,
      expect.arrayContaining([
        expect.objectContaining({ payload: expect.objectContaining({ id: "my-point" }) }),
      ]),
    );
    const points = spy.mock.lastCall?.[0];
    expect(points?.[0]).not.toHaveProperty("id", "my-point");
  });
});
