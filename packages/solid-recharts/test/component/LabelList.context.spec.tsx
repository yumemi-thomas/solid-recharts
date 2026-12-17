// Not from recharts: the contract between LabelList and the graphical items that provide its entries,
// its theme and its colors. All of it must follow changes at runtime.
import { type Accessor, createMemo, createSignal, flush, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { LabelList, RechartsThemeProvider, Surface } from "../../src";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
} from "../../src/component/LabelList";
import type { RechartsTheme } from "../../src/theme/RechartsTheme";
import {
  type DataLabelColors,
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  useSeriesLabelThemeResolver,
} from "../../src/theme/labelTheme";

function createEntry(value: number, originalDataIndex?: number): CartesianLabelListEntry {
  const viewBox = { x: 10, y: 10, width: 20, height: 20, upperWidth: 20, lowerWidth: 20 };
  return { ...viewBox, viewBox, value, payload: { value }, fill: "green", originalDataIndex };
}

const theme: RechartsTheme = {
  graphicalItems: [{ label: { style: { "font-weight": "bold" } } }],
  pageBackground: "white",
};

function GraphicalItem(props: {
  entries: Accessor<ReadonlyArray<CartesianLabelListEntry>>;
  colors?: DataLabelColors;
  children: JSX.Element;
}): JSX.Element {
  const resolveLabelTheme = useSeriesLabelThemeResolver((t) => t.graphicalItems[0]);
  const entries = createMemo(() => untrack(() => props.entries)(), { lazy: true });
  const colors = untrack(() => props.colors) ?? { hasFilledShapes: true };
  return (
    <DataLabelThemeContextProvider value={resolveLabelTheme}>
      <DataLabelColorsContextProvider value={colors}>
        <CartesianLabelListContextProvider value={entries}>
          {props.children}
        </CartesianLabelListContextProvider>
      </DataLabelColorsContextProvider>
    </DataLabelThemeContextProvider>
  );
}

function getLabels(container: Element): ReadonlyArray<SVGTextElement> {
  return Array.from(container.querySelectorAll<SVGTextElement>("text.recharts-label"));
}

describe("LabelList context", () => {
  it("builds lazy entries only for a consumer, once for all of them", () => {
    const build = vi.fn(() => [createEntry(1), createEntry(2)]);
    const [isShown, setShown] = createSignal(false);
    const { container } = render(() => (
      <Surface width={100} height={100}>
        <GraphicalItem entries={build}>
          {isShown() ? (
            <>
              <LabelList />
              <LabelList />
            </>
          ) : null}
        </GraphicalItem>
      </Surface>
    ));
    flush();
    expect(build).not.toHaveBeenCalled();

    setShown(true);
    flush();
    expect(build).toHaveBeenCalledTimes(1);
    expect(getLabels(container).map((label) => label.textContent)).toEqual(["1", "2", "1", "2"]);
  });

  it("keeps the text elements and updates them when the entries change", () => {
    const [entries, setEntries] = createSignal([createEntry(1), createEntry(2)]);
    const { container } = render(() => (
      <Surface width={100} height={100}>
        <GraphicalItem entries={() => entries()}>
          <LabelList />
        </GraphicalItem>
      </Surface>
    ));
    const before = getLabels(container);
    expect(before.map((label) => label.textContent)).toEqual(["1", "2"]);

    setEntries([createEntry(3), createEntry(4)]);
    flush();
    expect(getLabels(container)).toEqual(before);
    expect(before.map((label) => label.textContent)).toEqual(["3", "4"]);
  });

  it("uses the data index for ids and accessors, and the position for colors", () => {
    const valueAccessor = vi.fn((_entry: unknown, index: number) => `#${index}`);
    const getShapeColors = vi.fn((index: number) => ({ stroke: ["red", "blue"][index] }));
    const { container } = render(() => (
      <RechartsThemeProvider value={theme}>
        <Surface width={100} height={100}>
          <GraphicalItem
            entries={() => [createEntry(1, 2), createEntry(2, 5)]}
            colors={{ hasFilledShapes: false, getShapeColors }}
          >
            <LabelList id="list" valueAccessor={valueAccessor} />
          </GraphicalItem>
        </Surface>
      </RechartsThemeProvider>
    ));
    const labels = getLabels(container);
    expect(labels.map((label) => label.id)).toEqual(["list-2", "list-5"]);
    expect(labels.map((label) => label.textContent)).toEqual(["#2", "#5"]);
    expect(labels.map((label) => label.getAttribute("fill"))).toEqual(["red", "blue"]);
  });

  it("follows a theme that changes at runtime", () => {
    const [activeTheme, setActiveTheme] = createSignal<RechartsTheme | undefined>(undefined);
    const ThemedList = () => (
      <RechartsThemeProvider value={activeTheme()}>
        <Surface width={100} height={100}>
          <GraphicalItem entries={() => [createEntry(1)]}>
            <LabelList position="inside" />
          </GraphicalItem>
        </Surface>
      </RechartsThemeProvider>
    );
    const { container } = render(() => <ThemedList />);
    const [label] = getLabels(container);
    expect(label).toHaveAttribute("fill", "green");
    expect(label?.style.fontWeight).toBe("");

    setActiveTheme(theme);
    flush();
    expect(label).toHaveAttribute("fill", "white");
    expect(label?.style.fontWeight).toBe("bold");
  });
});
