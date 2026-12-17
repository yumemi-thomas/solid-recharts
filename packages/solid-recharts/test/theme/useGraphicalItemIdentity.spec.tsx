// Ported from recharts 3.11.3 test/theme/useGraphicalItemIdentity.spec.tsx.
// Harness: the hook takes a getter of the dataKey, and returns a stable selector.
import { createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { renderHook } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { type RechartsTheme, RechartsThemeProvider } from "../../src";
import { RechartsStoreProvider } from "../../src/state/RechartsStoreProvider";
import type { LineSettings } from "../../src/state/types/LineSettings";
import {
  useGraphicalItemIdentity,
  useGraphicalItemThemeFill,
} from "../../src/theme/useGraphicalItemIdentity";

const theme: RechartsTheme = {
  graphicalItems: [{ stroke: "red" }, { stroke: "blue" }],
};

function createLineSettings(id: string, dataKey: string): LineSettings {
  return {
    id,
    type: "line",
    data: undefined,
    dataKey,
    hide: false,
    xAxisId: 0,
    yAxisId: 0,
    zAxisId: 0,
    isPanorama: false,
  };
}

function createWrapper(
  dataKeys: ReadonlyArray<string>,
  getTheme: () => RechartsTheme | undefined = () => theme,
) {
  const preloadedState = {
    graphicalItems: {
      cartesianItems: dataKeys.map((dataKey, index) =>
        createLineSettings(`line-${index}`, dataKey),
      ),
      polarItems: [],
    },
  };

  return function Wrapper(props: { children: JSX.Element }) {
    return (
      <RechartsThemeProvider value={getTheme()}>
        <RechartsStoreProvider preloadedState={preloadedState}>
          {props.children}
        </RechartsStoreProvider>
      </RechartsThemeProvider>
    );
  };
}

describe("useGraphicalItemIdentity", () => {
  it("selects the theme entry using all graphical item dataKeys from Redux", () => {
    const { result } = renderHook(() => useGraphicalItemIdentity(() => "revenue", {}), {
      wrapper: createWrapper(["revenue", "profit"]),
    });

    expect(result(theme)).toBe(theme.graphicalItems[1]);
  });

  it("includes the current dataKey when it is not registered in Redux yet", () => {
    const { result } = renderHook(() => useGraphicalItemIdentity(() => "revenue", {}), {
      wrapper: createWrapper(["profit"]),
    });

    expect(result(theme)).toBe(theme.graphicalItems[1]);
  });

  it("returns undefined when the graphical item has no dataKey", () => {
    const { result } = renderHook(() => useGraphicalItemIdentity(() => undefined, {}), {
      wrapper: createWrapper(["profit"]),
    });

    expect(result(theme)).toBeUndefined();
  });

  it.each([{ fill: "red" }, { stroke: "red" }, { fill: "red", strokeWidth: 3 }])(
    "returns the theme entry without its colors when the graphical item sets its own color %s",
    (explicitProps) => {
      const { result } = renderHook(
        () => useGraphicalItemIdentity(() => "revenue", explicitProps),
        {
          wrapper: createWrapper(["revenue", "profit"]),
        },
      );

      const themeWithStyles: RechartsTheme = {
        graphicalItems: [
          { stroke: "red" },
          {
            fill: "blue",
            stroke: "navy",
            strokeWidth: 2,
            active: { fill: "white" },
            label: { background: true },
          },
        ],
      };
      expect(result(themeWithStyles)).toEqual({
        strokeWidth: 2,
        active: { fill: "white" },
        label: { background: true },
      });
      // the same object every time, so that selectors stay stable
      expect(result(themeWithStyles)).toBe(result(themeWithStyles));
    },
  );

  it.each([
    { name: "Revenue", fill: undefined },
    { fillOpacity: 0.5 },
    { strokeOpacity: 0.5 },
    { strokeWidth: 3 },
    { strokeDasharray: "3 3" },
  ])(
    "keeps the theme entry when the graphical item sets no color of its own %s",
    (explicitProps) => {
      const { result } = renderHook(
        () => useGraphicalItemIdentity(() => "revenue", explicitProps),
        {
          wrapper: createWrapper(["revenue", "profit"]),
        },
      );

      expect(result(theme)).toBe(theme.graphicalItems[1]);
    },
  );

  it("uses an empty dataKey list outside a theme provider", () => {
    const { result } = renderHook(() => useGraphicalItemIdentity(() => "profit", {}));

    expect(result(theme)).toBe(theme.graphicalItems[0]);
  });

  it("updates the selector when the dataKey changes", () => {
    const [dataKey, setDataKey] = createSignal("profit");
    const { result } = renderHook(() => useGraphicalItemIdentity(dataKey, {}), {
      wrapper: createWrapper(["profit", "revenue"]),
    });

    expect(result(theme)).toBe(theme.graphicalItems[0]);

    setDataKey("revenue");
    flush();

    expect(result(theme)).toBe(theme.graphicalItems[1]);
  });
});

describe("useGraphicalItemThemeFill (Solid: changes at runtime)", () => {
  it("follows the theme and the own color of the graphical item", () => {
    const definition = (): undefined => undefined;
    const fillObject = { color: "teal", definition };
    const [activeTheme, setActiveTheme] = createSignal<RechartsTheme | undefined>(undefined);
    const [ownFill, setOwnFill] = createSignal<string | undefined>(undefined);
    const explicitProps = {
      get fill() {
        return ownFill();
      },
    };
    const { result } = renderHook(() => useGraphicalItemThemeFill(() => "profit", explicitProps), {
      wrapper: createWrapper(["profit"], activeTheme),
    });
    expect(result()).toBeUndefined();

    setActiveTheme({ graphicalItems: [{ fill: fillObject }] });
    flush();
    expect(result()).toBe(fillObject);

    setOwnFill("red");
    flush();
    expect(result()).toBeUndefined();

    setOwnFill(undefined);
    setActiveTheme({ graphicalItems: [{ fill: "teal" }] });
    flush();
    expect(result()).toBeUndefined();
  });
});
