// Ported from recharts 3.11.3 test/hooks/useAxisInverseBandScale.spec.tsx.
// The hooks return accessors here, so the combined hooks return one too.
import { describe, expect, it } from "vitest";
import {
  Bar,
  BarChart,
  useXAxisInverseDataSnapScale,
  useXAxisInverseScale,
  useXAxisTicks,
  useYAxisInverseDataSnapScale,
  useYAxisInverseScale,
  useYAxisTicks,
  XAxis,
  YAxis,
} from "../../src";
import { createSelectorTestCase } from "../helper/createSelectorTestCase";

const data = [
  { name: "A", value: 10 },
  { name: "B", value: 20 },
  { name: "C", value: 30 },
];

function useXCategoryScales() {
  const inverse = useXAxisInverseScale();
  const snap = useXAxisInverseDataSnapScale();
  const ticks = useXAxisTicks();
  return () => ({ inverse: inverse(), snap: snap(), ticks: ticks() });
}

function useYCategoryScales() {
  const inverse = useYAxisInverseScale();
  const snap = useYAxisInverseDataSnapScale();
  const ticks = useYAxisTicks();
  return () => ({ inverse: inverse(), snap: snap(), ticks: ticks() });
}

describe("inverse scales on bar chart categories", () => {
  it.each([false, true])("snaps inside each horizontal band with reversed=%s", (reversed) => {
    const renderTestCase = createSelectorTestCase((props) => (
      <BarChart width={600} height={300} data={data}>
        <XAxis dataKey="name" reversed={reversed} />
        <YAxis />
        <Bar dataKey="value" isAnimationActive={false} />
        {props.children}
      </BarChart>
    ));
    const { spy } = renderTestCase(useXCategoryScales);
    const result = spy.mock.lastCall?.[0];
    expect(result?.ticks).toHaveLength(3);
    expect(result?.inverse).toBeDefined();
    expect(result?.snap).toBeDefined();
    for (const tick of result?.ticks ?? []) {
      for (const offset of [-60, 0, 60]) {
        expect(result?.inverse?.(tick.coordinate + offset)).toBe(tick.value);
        expect(result?.snap?.(tick.coordinate + offset)).toBe(tick.value);
      }
    }
  });

  it.each([false, true])("snaps inside each vertical band with reversed=%s", (reversed) => {
    const renderTestCase = createSelectorTestCase((props) => (
      <BarChart width={600} height={600} data={data} layout="vertical">
        <XAxis type="number" />
        <YAxis type="category" dataKey="name" reversed={reversed} />
        <Bar dataKey="value" isAnimationActive={false} />
        {props.children}
      </BarChart>
    ));
    const { spy } = renderTestCase(useYCategoryScales);
    const result = spy.mock.lastCall?.[0];
    expect(result?.ticks).toHaveLength(3);
    expect(result?.inverse).toBeDefined();
    expect(result?.snap).toBeDefined();
    for (const tick of result?.ticks ?? []) {
      for (const offset of [-60, 0, 60]) {
        expect(result?.inverse?.(tick.coordinate + offset)).toBe(tick.value);
        expect(result?.snap?.(tick.coordinate + offset)).toBe(tick.value);
      }
    }
  });
});
