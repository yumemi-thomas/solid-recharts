import { describe, expect, it } from "vitest";
import { render } from "@solidjs/testing-library";
import {
  DefaultTooltipContent,
  type Props as DefaultTooltipContentProps,
} from "../../src/component/DefaultTooltipContent";

describe("DefaultTooltipContent", () => {
  const mockProps: DefaultTooltipContentProps = {
    accessibilityLayer: true,
    contentStyle: {},
    itemStyle: {},
    labelStyle: {},
    separator: " : ",
    label: 2,
    payload: [
      {
        stroke: "#3182bd",
        fill: "#3182bd",
        dataKey: "uv",
        name: "uv",
        color: "#3182bd",
        value: 200,
        graphicalItemId: "recharts-area-0",
      },
    ],
    itemSorter: (d) => d.name,
    labelFormatter: () => "mock labelFormatter",
  };

  it("renders without crashing, finds div with default class attr", () => {
    const { container } = render(() => <DefaultTooltipContent {...mockProps} />);
    expect(container.querySelectorAll("div.recharts-default-tooltip")).toHaveLength(1);
  });

  it("does not render any name or value when tooltip formatter returns null", () => {
    const mockPropsWithFormatter: DefaultTooltipContentProps = {
      ...mockProps,
      formatter: () => null,
    };
    const { container } = render(() => <DefaultTooltipContent {...mockPropsWithFormatter} />);
    const tooltip = container.querySelectorAll("div.recharts-default-tooltip");
    expect(tooltip).toHaveLength(1);

    expect(tooltip[0]).toHaveTextContent("mock labelFormatter");
  });

  it("renders the value returned by the formatter as a recharts tooltip item", () => {
    const mockPropsWithFormatter: DefaultTooltipContentProps = {
      ...mockProps,
      formatter: () => "SOME VALUE",
    };
    const { container } = render(() => <DefaultTooltipContent {...mockPropsWithFormatter} />);
    const tooltip = container.querySelectorAll("div.recharts-default-tooltip");
    expect(tooltip).toHaveLength(1);

    expect(tooltip[0]).toHaveTextContent("mock labelFormatteruv : SOME VALUE");
  });

  it("renders the name and value returned by the formatter as a recharts tooltip item", () => {
    const mockPropsWithFormatter: DefaultTooltipContentProps = {
      ...mockProps,
      formatter: () => ["SOME VALUE", "SOME NAME"],
    };
    const { container } = render(() => <DefaultTooltipContent {...mockPropsWithFormatter} />);
    const tooltip = container.querySelectorAll("div.recharts-default-tooltip");
    expect(tooltip).toHaveLength(1);

    expect(tooltip[0]).toHaveTextContent("mock labelFormatterSOME NAME : SOME VALUE");
  });

  // recharts renders `{entry.unit || ''}` (src/component/DefaultTooltipContent.tsx:190): a unit of 0 renders
  // nothing. Captured from recharts 3.11.3 in Chromium: `<span class="recharts-tooltip-item-unit"></span>`.
  it("renders an empty unit for a unit of 0", () => {
    const { container } = render(() => (
      <DefaultTooltipContent
        {...mockProps}
        payload={[
          {
            dataKey: "uv",
            name: "uv",
            value: 200,
            unit: 0,
            graphicalItemId: "recharts-area-0",
          },
        ]}
      />
    ));
    const unit = container.querySelector(".recharts-tooltip-item-unit");
    expect(unit).not.toBeNull();
    expect(unit?.textContent).toBe("");
  });

  it("renders without crashing when payload contains null or undefined entries", () => {
    const mockPropsWithSparsePayload: DefaultTooltipContentProps = {
      ...mockProps,
      payload: [
        {
          stroke: "#3182bd",
          fill: "#3182bd",
          dataKey: "uv",
          name: "A",
          color: "#3182bd",
          value: 10,
          graphicalItemId: "recharts-area-0",
        },
        undefined,
        null,
        {
          stroke: "#3182bd",
          fill: "#3182bd",
          dataKey: "uv",
          name: "B",
          color: "#3182bd",
          value: 20,
          graphicalItemId: "recharts-area-1",
        },
      ] as unknown as DefaultTooltipContentProps["payload"],
    };
    const { container } = render(() => <DefaultTooltipContent {...mockPropsWithSparsePayload} />);
    const tooltipItems = container.querySelectorAll("li.recharts-tooltip-item");
    expect(tooltipItems.length).toBe(2);
  });
});

it.each([
  { formatted: null, expected: "null" },
  { formatted: undefined, expected: "undefined" },
  { formatted: false, expected: "false" },
  { formatted: true, expected: "true" },
  { formatted: [[1, 2], 3], expected: "1,2,3" },
  { formatted: ["a", "b"], expected: "a,b" },
  { formatted: new Date(0), expected: String(new Date(0)) },
])("stringifies a non-element labelFormatter result ($expected)", ({ formatted, expected }) => {
  const { container } = render(() => (
    <DefaultTooltipContent label={1} payload={[]} labelFormatter={() => formatted} />
  ));
  expect(container.querySelector(".recharts-tooltip-label")?.textContent).toBe(expected);
});

it("preserves the element returned by labelFormatter", () => {
  const { container } = render(() => (
    <DefaultTooltipContent label={1} payload={[]} labelFormatter={() => <em>formatted</em>} />
  ));
  expect(container.querySelector(".recharts-tooltip-label em")).toHaveTextContent("formatted");
});
