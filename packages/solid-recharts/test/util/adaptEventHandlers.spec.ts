// Ported from recharts 3.11.3 test/util/ReactUtils.spec.tsx ("adaptEventHandlers").
import { describe, expect, test, vi } from "vitest";
import { adaptEventHandlers } from "../../src/util/adaptEventHandlers";

describe("adaptEventHandlers", () => {
  test("adaptEventHandlers return event attributes", () => {
    const result = adaptEventHandlers({
      a: 1,
      onMouseEnter: vi.fn(),
    });
    expect(Object.keys(result ?? {})).toContain("onMouseEnter");
    expect(Object.keys(result ?? {})).not.toContain("a");
  });

  test("adaptEventHandlers return null when input is not a props object", () => {
    expect(adaptEventHandlers(null)).toEqual(null);
    expect(adaptEventHandlers(vi.fn())).toEqual(null);
    expect(adaptEventHandlers(1)).toEqual(null);
  });

  test("adaptEventHandlers skips event props that are not functions", () => {
    const result = adaptEventHandlers({
      onMouseEnter: undefined,
      onMouseLeave: undefined,
      onClick: vi.fn(),
    });
    expect(Object.keys(result ?? {})).toEqual(["onClick"]);
  });
});
