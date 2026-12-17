// Subset port of recharts 3.8.1 test/polar/PolarRadiusAxis.spec.tsx (commit 7a23854).
// The radius axis (the value axis in a centric RadarChart) renders its axis line +
// numeric tick labels along `angle`. An explicit numeric `domain` gives it a domain
// without needing a Radar item (deferred). `flush()` because the axis registers via
// an effect and ticks compute from the store.
//
// Tier-A subset: structural parity (axis present, ≥1 tick with numeric labels, one
// axis line). Exact nice-tick geometry comes online with Radar + the full spec.
import { describe, expect, it } from "vitest";
import { flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { PolarAngleAxis, PolarRadiusAxis, Radar, RadarChart } from "../../src";

const data = [
  { subject: "Math", value: 120 },
  { subject: "English", value: 98 },
  { subject: "Science", value: 86 },
];

describe("<PolarRadiusAxis /> in RadarChart", () => {
  it("renders the axis line + numeric tick labels for an explicit domain", () => {
    const { container } = render(() => (
      <RadarChart width={500} height={500} data={data}>
        <PolarRadiusAxis domain={[0, 150]} allowDataOverflow />
      </RadarChart>
    ));
    flush();

    const axis = container.querySelector(".recharts-polar-radius-axis.radiusAxis");
    expect(axis).not.toBeNull();

    expect(container.querySelectorAll(".recharts-polar-radius-axis-line")).toHaveLength(1);

    const labels = container.querySelectorAll(".recharts-polar-radius-axis-tick-value");
    expect(labels.length).toBeGreaterThan(0);
    // Every tick label is a finite number (the radius scale is numeric).
    for (const l of labels) {
      expect(Number.isFinite(Number(l.textContent))).toBe(true);
    }
  });

  // recharts never reads `hide` when it renders a polar axis (PolarRadiusAxis.tsx:397-418).
  it("renders the axis even when hide is set, as recharts does", () => {
    const { container } = render(() => (
      <RadarChart width={500} height={500} data={data}>
        <PolarRadiusAxis domain={[0, 150]} allowDataOverflow hide />
      </RadarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-polar-radius-axis-tick").length).toBeGreaterThan(
      0,
    );
  });

  // recharts never reads `hide` when it renders a polar axis (PolarAngleAxis.tsx:476).
  it("renders a PolarAngleAxis even when hide is set, as recharts does", () => {
    const { container } = render(() => (
      <RadarChart width={500} height={500} data={data}>
        <PolarAngleAxis dataKey="subject" hide />
        <PolarRadiusAxis hide />
        <Radar dataKey="value" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();

    expect(container.querySelectorAll(".recharts-polar-angle-axis-tick")).toHaveLength(data.length);
    expect(container.querySelectorAll(".recharts-polar-radius-axis-tick").length).toBeGreaterThan(
      0,
    );
  });

  // recharts puts clsx('recharts-polar-radius-axis-tick', getClassNameFromUnknown(tick)) on each
  // tick group (PolarRadiusAxis.tsx:385).
  it("adds the class of a tick settings object to each tick group", () => {
    const { container } = render(() => (
      <RadarChart width={500} height={500} data={data}>
        <PolarRadiusAxis tick={{ class: "rt" }} />
        <Radar dataKey="value" isAnimationActive={false} />
      </RadarChart>
    ));
    flush();

    const ticks = container.querySelectorAll(".recharts-polar-radius-axis-tick");
    expect(ticks.length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".recharts-polar-radius-axis-tick.rt")).toHaveLength(
      ticks.length,
    );
  });
});
