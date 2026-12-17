import { describe, expect, it } from "vitest";
import type { RechartsRootState } from "../../../src/state/store";
import { selectPieSectors } from "../../../src/state/selectors/pieSelectors";
import { Pie, PieChart } from "../../../src";
import type { PieSectorDataItem } from "../../../src/polar/Pie";
import {
  shouldReturnFromInitialState,
  shouldReturnUndefinedOutOfContext,
} from "../../helper/selectorTestHelpers";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { assertNotNull } from "../../helper/assertNotNull";

/*
 * Ported from recharts 3.8.1 test/state/selectors/pieSelectors.spec.tsx.
 * Omitted:
 *  - the big "after interaction" golden test (depends on the storybook `pageData`
 *    dataset + a React useState button + render-count assertions — N/A here).
 *  - the "should include custom data properties in PieSectorDataItem" test. That
 *    asserts recharts spreads the raw data entry onto each sector (so `customProp`/
 *    `extraField` appear at the sector top level). This port DELIBERATELY does not
 *    spread the data entry onto the sector (see Pie.tsx header: the
 *    `@ts-expect-error`-laden unknown-data spreads are replaced with typed
 *    coercion — the data stays in `sector.payload`), and adds a Solid `class`
 *    field. So that exact-shape assertion targets an intentional deviation.
 * Ported: the pure value assertions and the issue #1698 zero-value paddingAngle
 * regression (a behavioural, not shape, assertion).
 */

describe("selectPieSectors", () => {
  const selector = (state: RechartsRootState) => selectPieSectors(state, "pie-id", []);

  shouldReturnUndefinedOutOfContext(selector);
  shouldReturnFromInitialState(selector, undefined);
});

describe("selectPieSectors paddingAngle", () => {
  describe("when data contains zero-value items and paddingAngle is set", () => {
    // https://github.com/recharts/recharts/issues/1698
    // Zero-value sectors should not consume paddingAngle, which would create a double gap
    const renderZeroValueTestCase = createSelectorTestCase((props) => (
      <PieChart width={400} height={400}>
        <Pie
          dataKey="value"
          data={[
            { name: "A", value: 400 },
            { name: "B", value: 300 },
            { name: "C", value: 0 },
            { name: "D", value: 200 },
          ]}
          cx={200}
          cy={200}
          outerRadius={80}
          paddingAngle={5}
          id="pie-id"
        />
        {props.children}
      </PieChart>
    ));

    it("should set paddingAngle to 0 for zero-value sectors", () => {
      const { spy } = renderZeroValueTestCase((state) => selectPieSectors(state, "pie-id", []));
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(sectors).toHaveLength(4);
      // Non-zero sectors have paddingAngle = 5
      expect(sectors[0].paddingAngle).toBe(5);
      expect(sectors[1].paddingAngle).toBe(5);
      // Zero-value sector must have paddingAngle = 0, not 5
      expect(sectors[2].paddingAngle).toBe(0);
      expect(sectors[3].paddingAngle).toBe(5);
    });
  });

  describe("when data contains null-value items and paddingAngle is set", () => {
    // https://github.com/recharts/recharts/issues/7965
    const renderNullValueTestCase = createSelectorTestCase((props) => (
      <PieChart width={400} height={400}>
        <Pie
          dataKey="value"
          data={[
            { name: "A", value: 1 },
            { name: "Missing", value: null },
            { name: "B", value: 1 },
          ]}
          cx={200}
          cy={200}
          outerRadius={80}
          paddingAngle={5}
          id="pie-id"
        />
        {props.children}
      </PieChart>
    ));

    it("should treat null-value sectors like zero-value sectors", () => {
      const { spy } = renderNullValueTestCase((state) => selectPieSectors(state, "pie-id", []));
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(
        sectors.map(({ startAngle, endAngle, paddingAngle }: PieSectorDataItem) => ({
          startAngle,
          endAngle,
          paddingAngle,
        })),
      ).toEqual([
        { startAngle: 0, endAngle: 175, paddingAngle: 5 },
        { startAngle: 175, endAngle: 175, paddingAngle: 0 },
        { startAngle: 180, endAngle: 355, paddingAngle: 5 },
      ]);
    });
  });

  describe("when data starts with a zero-value item and paddingAngle is set", () => {
    const renderLeadingZeroTestCase = createSelectorTestCase((props) => (
      <PieChart width={400} height={400}>
        <Pie
          dataKey="value"
          data={[
            { name: "Zero", value: 0 },
            { name: "A", value: 1 },
            { name: "B", value: 1 },
          ]}
          cx={200}
          cy={200}
          outerRadius={80}
          startAngle={180}
          endAngle={0}
          paddingAngle={10}
          id="pie-id"
        />
        {props.children}
      </PieChart>
    ));

    it("should not put padding in front of the first non-zero sector", () => {
      const { spy } = renderLeadingZeroTestCase((state) => selectPieSectors(state, "pie-id", []));
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(
        sectors.map(({ startAngle, endAngle, paddingAngle }: PieSectorDataItem) => ({
          startAngle,
          endAngle,
          paddingAngle,
        })),
      ).toEqual([
        { startAngle: 180, endAngle: 180, paddingAngle: 0 },
        { startAngle: 180, endAngle: 95, paddingAngle: 0 },
        { startAngle: 85, endAngle: 0, paddingAngle: -10 },
      ]);
    });
  });

  describe("when the only non-zero value comes after a zero value and paddingAngle is set", () => {
    const renderSingleNonZeroTestCase = createSelectorTestCase((props) => (
      <PieChart width={400} height={400}>
        <Pie
          dataKey="value"
          data={[
            { name: "Zero", value: 0 },
            { name: "A", value: 1 },
          ]}
          cx={200}
          cy={200}
          outerRadius={80}
          paddingAngle={10}
          id="pie-id"
        />
        {props.children}
      </PieChart>
    ));

    it("should close the full circle like a pie with only that value", () => {
      const { spy } = renderSingleNonZeroTestCase((state) => selectPieSectors(state, "pie-id", []));
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(
        sectors.map(({ startAngle, endAngle, paddingAngle }: PieSectorDataItem) => ({
          startAngle,
          endAngle,
          paddingAngle,
        })),
      ).toEqual([
        { startAngle: 0, endAngle: 0, paddingAngle: 0 },
        { startAngle: 0, endAngle: 360, paddingAngle: 0 },
      ]);
    });
  });

  describe("when maxRadius is set", () => {
    // https://github.com/recharts/recharts/issues/4885
    // maxRadius should cap the radius that percentage-based innerRadius/outerRadius resolve against,
    // regardless of how much bigger the chart's own width/height are.
    const renderMaxRadiusTestCase = (maxRadius: number | undefined) =>
      createSelectorTestCase((props) => (
        <PieChart width={800} height={800}>
          <Pie
            dataKey="value"
            data={[{ name: "A", value: 400 }]}
            cx="50%"
            cy="50%"
            outerRadius="80%"
            maxRadius={maxRadius}
            id="pie-id"
          />
          {props.children}
        </PieChart>
      ));

    it("should resolve percentage outerRadius against maxRadius when provided", () => {
      const { spy } = renderMaxRadiusTestCase(100)((state) =>
        selectPieSectors(state, "pie-id", []),
      );
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(sectors[0].outerRadius).toBe(80);
    });

    it("should fall back to a radius derived from chart size when maxRadius is not provided", () => {
      const { spy } = renderMaxRadiusTestCase(undefined)((state) =>
        selectPieSectors(state, "pie-id", []),
      );
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(sectors[0].outerRadius).toBe(316);
    });

    it("should preserve a zero maxRadius when resolving percentage radii", () => {
      const { spy } = renderMaxRadiusTestCase(0)((state) => selectPieSectors(state, "pie-id", []));
      const sectors = spy.mock.lastCall?.[0];
      assertNotNull(sectors);
      expect(sectors[0].outerRadius).toBe(0);
      expect(sectors[0].maxRadius).toBe(0);
    });
  });
});
