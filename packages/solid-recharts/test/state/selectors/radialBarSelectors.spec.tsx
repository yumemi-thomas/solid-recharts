// Ported from recharts 3.11.3 test/state/selectors/radialBarSelectors.spec.tsx.
// There are no re-renders here. What upstream protects is that consumers do not see a new result when
// the inputs are stable; this selector leaves that to the tracked reads of its consumer (ADR-0001).
import { describe, expect, it, vi } from "vitest";
import { RadialBarChart, RadialBar } from "../../../src";
import { createSelectorTestCase } from "../../helper/createSelectorTestCase";
import { selectRadialBarSectors } from "../../../src/state/selectors/radialBarSelectors";
import { RadialBarSettings } from "../../../src/state/types/RadialBarSettings";
import { createEffect, flush } from "solid-js";
import { assertNotNull } from "../../helper/assertNotNull";
import { useAppSelector, useAppStore } from "../../../src/state/hooks";
import type { RechartsStore } from "../../../src/state/store";

describe("selectRadialBarSectors", () => {
  const radialBarSettings: RadialBarSettings = {
    id: "radial-bar-uv",
    dataKey: "pv",
    minAngle: 0,
    minPointSize: 0,
    stackId: undefined,
    maxBarSize: undefined,
    barSize: undefined,
    type: "radialBar",
    angleAxisId: 0,
    radiusAxisId: 0,
    data: undefined,
    hide: false,
  };

  const data = [
    { name: "A", pv: 100 },
    { name: "B", pv: 200 },
  ];

  const renderTestCase = createSelectorTestCase((props) => (
    <RadialBarChart width={500} height={500} data={data}>
      <RadialBar dataKey="pv" isAnimationActive={false} />
      {props.children}
    </RadialBarChart>
  ));

  it("should return the same instance on re-render if inputs are stable", () => {
    let store: RechartsStore | undefined;
    const spy = vi.fn();
    renderTestCase(() => {
      store = useAppStore();
      const sectors = useAppSelector((state) =>
        selectRadialBarSectors(state, 0, 0, radialBarSettings, undefined),
      );
      createEffect(sectors, (value) => spy(value));
    });
    assertNotNull(store);
    const callsBefore = spy.mock.calls.length;
    const before = spy.mock.lastCall?.[0];
    expect(before).toHaveLength(2);

    store.actions.layout.setScale(2);
    store.actions.tooltip.setMouseOverAxisIndex({
      activeIndex: "0",
      activeDataKey: undefined,
      activeCoordinate: { x: 1, y: 1 },
    });
    flush();

    expect(spy).toHaveBeenCalledTimes(callsBefore);
  });
});
