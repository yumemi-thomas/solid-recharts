// The port's `sortBy` stands in for es-toolkit `compat/sortBy`, which recharts imports at every call
// site the port uses it for (vendor/recharts-reference/src/state/selectors/legendSelectors.ts:2,
// src/util/ChartUtils.ts:1, src/state/selectors/selectors.ts:2, src/component/DefaultTooltipContent.tsx:7).
// Expectations follow es-toolkit 1.50's compat `compareValues` (recharts' lockfile version): real values
// ascending, then symbol, null, undefined and NaN, ties in their original order.
import { describe, expect, it } from "vitest";
import { sortBy } from "../../src/util/collectionUtils";

describe("sortBy (es-toolkit compat semantics)", () => {
  const sym = Symbol("s");
  const items = [
    { id: "nan", v: Number.NaN },
    { id: "undefined", v: undefined },
    { id: "two", v: 2 },
    { id: "null", v: null },
    { id: "symbol", v: sym },
    { id: "one", v: 1 },
  ];

  it("orders symbol, null, undefined and NaN after every other value", () => {
    expect(sortBy(items, ["v"]).map((item) => item.id)).toEqual([
      "one",
      "two",
      "symbol",
      "null",
      "undefined",
      "nan",
    ]);
  });

  it("keeps the original order of equal criteria", () => {
    const tied = [
      { id: "a", v: undefined },
      { id: "b", v: 1 },
      { id: "c", v: undefined },
      { id: "d", v: 1 },
    ];
    expect(sortBy(tied, [(item) => item.v]).map((item) => item.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("compares strings and mixed values with the relational operators", () => {
    const mixed = [{ v: "b" }, { v: "a" }, { v: "10" }, { v: 9 }];
    expect(sortBy(mixed, ["v"]).map((item) => item.v)).toEqual(["10", "a", "b", 9]);
  });
});
