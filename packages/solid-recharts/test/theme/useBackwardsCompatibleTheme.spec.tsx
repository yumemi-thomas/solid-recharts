// Ported from recharts 3.11.3 test/theme/useBackwardsCompatibleTheme.spec.tsx.
// Harness: the hook takes a getter of the props and returns an accessor. It also returns a live
// view, so the last describe block checks props and themes that change at runtime.
import { createSignal, flush, merge } from "solid-js";
import type { JSX } from "@solidjs/web";
import { renderHook } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { type RechartsTheme, RechartsThemeProvider } from "../../src";
import { useBackwardsCompatibleTheme } from "../../src/theme/useBackwardsCompatibleTheme";

type Props = {
  color?: string;
  size?: number;
};

const theme: RechartsTheme = {
  graphicalItems: [],
  axis: {
    stroke: "black",
  },
};

describe("useBackwardsCompatibleTheme", () => {
  it("returns explicit props when no theme or legacy defaults are provided", () => {
    const explicitProps: Props = { color: "red", size: 10 };

    const { result } = renderHook(() =>
      useBackwardsCompatibleTheme(
        () => undefined,
        () => explicitProps,
        undefined,
      ),
    );

    expect(result()).toBe(explicitProps);
  });

  it("applies legacy defaults when no theme is provided", () => {
    const explicitProps: Props = { color: "red" };
    const legacyDefaults: Partial<Props> = { color: "blue", size: 10 };

    const { result } = renderHook(() =>
      useBackwardsCompatibleTheme(
        () => undefined,
        () => explicitProps,
        legacyDefaults,
      ),
    );

    expect(result()).toEqual({ color: "red", size: 10 });
    expect(explicitProps).toEqual({ color: "red" });
  });

  it("applies legacy defaults when the provider explicitly has no theme", () => {
    const explicitProps: Props = { size: 10 };
    const legacyDefaults: Partial<Props> = { color: "blue", size: 20 };

    const { result } = renderHook(
      () =>
        useBackwardsCompatibleTheme(
          () => undefined,
          () => explicitProps,
          legacyDefaults,
        ),
      {
        wrapper: (props: { children: JSX.Element }) => (
          <RechartsThemeProvider value={undefined}>{props.children}</RechartsThemeProvider>
        ),
      },
    );

    expect(result()).toEqual({ color: "blue", size: 10 });
  });

  it("does not call the selector when no theme is provided", () => {
    const themeSelector = vi.fn(() => ({ color: "blue" }));

    renderHook(() => useBackwardsCompatibleTheme<Props>(themeSelector, () => ({}), undefined));

    expect(themeSelector).not.toHaveBeenCalled();
  });

  it("applies the selected theme slice as defaults", () => {
    const explicitProps: Props = { color: "red" };
    const themeSlice: Partial<Props> = { color: "blue", size: 10 };
    const themeSelector = vi.fn(() => themeSlice);

    const { result } = renderHook(
      () => useBackwardsCompatibleTheme(themeSelector, () => explicitProps, { size: 20 }),
      {
        wrapper: (props: { children: JSX.Element }) => (
          <RechartsThemeProvider value={theme}>{props.children}</RechartsThemeProvider>
        ),
      },
    );

    expect(themeSelector).toHaveBeenCalledWith(theme);
    expect(result()).toEqual({ color: "red", size: 10 });
    expect(explicitProps).toEqual({ color: "red" });
  });

  it("preserves explicit props without applying legacy defaults when the theme has no matching slice", () => {
    const explicitProps: Props = { color: "red" };

    const { result } = renderHook(
      () =>
        useBackwardsCompatibleTheme(
          () => undefined,
          () => explicitProps,
          { color: "blue", size: 20 },
        ),
      {
        wrapper: (props: { children: JSX.Element }) => (
          <RechartsThemeProvider value={theme}>{props.children}</RechartsThemeProvider>
        ),
      },
    );

    expect(result()).toEqual(explicitProps);
  });

  describe("changes at runtime (Solid)", () => {
    const selectAxis = (activeTheme: RechartsTheme): Partial<Props> => ({
      color: typeof activeTheme.axis?.stroke === "string" ? activeTheme.axis.stroke : undefined,
    });

    it("follows the theme as it is set, replaced, and removed", () => {
      const [activeTheme, setActiveTheme] = createSignal<RechartsTheme | undefined>(undefined);
      const { result } = renderHook(
        () => useBackwardsCompatibleTheme<Props>(selectAxis, () => ({}), { color: "legacy" }),
        {
          wrapper: (props: { children: JSX.Element }) => (
            <RechartsThemeProvider value={activeTheme()}>{props.children}</RechartsThemeProvider>
          ),
        },
      );
      expect(result().color).toBe("legacy");

      setActiveTheme(theme);
      flush();
      expect(result().color).toBe("black");

      setActiveTheme({ graphicalItems: [], axis: { stroke: "white" } });
      flush();
      expect(result().color).toBe("white");

      setActiveTheme(undefined);
      flush();
      expect(result().color).toBe("legacy");
    });

    it("follows an explicit prop as it is set and removed", () => {
      const [color, setColor] = createSignal<string | undefined>(undefined);
      const explicitProps: Props = merge({
        get color() {
          return color();
        },
      });
      const { result } = renderHook(() =>
        useBackwardsCompatibleTheme<Props>(
          () => undefined,
          () => explicitProps,
          { color: "legacy" },
        ),
      );
      const view = result();
      expect(view.color).toBe("legacy");

      setColor("red");
      flush();
      expect(result().color).toBe("red");
      // a live view: the same object yields the new value
      expect(result()).toBe(view);

      setColor(undefined);
      flush();
      expect(result().color).toBe("legacy");
    });
  });
});
