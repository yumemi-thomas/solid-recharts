// Spec for CartesianGrid: draws horizontal + vertical grid lines aligned to the
// axis ticks across the plot area.
import { describe, expect, it } from "vitest";
import { flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { LineChart, Line, XAxis, YAxis, CartesianGrid } from "../../src";
import { PageData } from "../_data";

describe("<CartesianGrid />", () => {
  it("draws vertical lines at X ticks and horizontal lines at Y ticks", () => {
    const { container } = render(() => (
      <LineChart
        width={400}
        height={400}
        data={PageData}
        margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
      >
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="name" />
        <YAxis />
        <Line dataKey="uv" stroke="#ff7300" />
      </LineChart>
    ));
    flush();

    expect(container.querySelector(".recharts-cartesian-grid")).not.toBeNull();

    // One vertical line per X category (6).
    const verticalLines = container.querySelectorAll(".recharts-cartesian-grid-vertical line");
    expect(verticalLines).toHaveLength(PageData.length);

    // Horizontal lines at the Y nice ticks (>0).
    const horizontalLines = container.querySelectorAll(".recharts-cartesian-grid-horizontal line");
    expect(horizontalLines.length).toBeGreaterThan(0);

    // Dash pattern is forwarded.
    expect(verticalLines[0]?.getAttribute("stroke-dasharray")).toBe("3 3");
  });

  // recharts passes the grid's props, className included, to each line: LineItem spreads
  // svgPropertiesNoEvents(lineItemProps) onto a default <line> (CartesianGrid.tsx:284-313, 331-341).
  it("puts its class on every default grid line", () => {
    const { container } = render(() => (
      <LineChart width={400} height={300} data={PageData}>
        <CartesianGrid class="cg" />
        <XAxis dataKey="name" />
        <YAxis />
        <Line dataKey="uv" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    const lines = container.querySelectorAll(".recharts-cartesian-grid line");
    expect(lines.length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".recharts-cartesian-grid line.cg")).toHaveLength(
      lines.length,
    );
  });

  it("passes its class to a function line option", () => {
    const classes: Array<string | undefined> = [];
    render(() => (
      <LineChart width={400} height={300} data={PageData}>
        <CartesianGrid
          class="cg"
          vertical={false}
          horizontal={(lineProps) => {
            classes.push(lineProps.class);
            return <line />;
          }}
        />
        <XAxis dataKey="name" />
        <YAxis />
        <Line dataKey="uv" isAnimationActive={false} />
      </LineChart>
    ));
    flush();
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.every((c) => c === "cg")).toBe(true);
  });
});
