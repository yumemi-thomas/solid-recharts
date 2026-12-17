// Tier B port of recharts 3.8.1 test/state/hooks.spec.tsx.
//
// The recharts spec tests the react-redux binding and Redux store mechanics:
// `useAppSelector` via useSyncExternalStore, `useAppDispatch`/`dispatch(action)`,
// re-render-on-dispatch, and `store.subscribe(spy)`. None of that exists in the
// Solid-native rewrite (no Redux store, no dispatch, no re-render). This spec is
// re-expressed against the equivalent Solid-native contract, preserving the
// behavioral guarantees recharts cared about:
//   - outside a chart, `useAppSelector` yields `undefined` and never throws;
//   - inside the provider, it yields the live state;
//   - it updates reactively when an action mutates the store;
//   - the store's actions are reachable inside the provider.
// The provider is supplied via renderHook's `wrapper`; reactive reads are
// asserted after `flush()` (Solid batches writes on microtasks).
import { describe, expect, it, vi } from "vitest";
import { createMemo, flush } from "solid-js";
import { renderHook } from "@solidjs/testing-library";
import { useAppSelector, useAppStateReader, useAppStore } from "../../src/state/hooks";
import { RechartsStoreProvider } from "../../src/state/RechartsStoreProvider";

describe("useAppSelector", () => {
  it("should return undefined when used outside of the store context", () => {
    const { result } = renderHook(() => useAppSelector((s) => s));
    expect(result()).toBeUndefined();
  });

  it("should not throw an error when used outside of the store context", () => {
    expect(() => renderHook(() => useAppSelector((s) => s))).not.toThrow();
  });

  it("should return state when inside the store provider", () => {
    const { result } = renderHook(() => useAppSelector((s) => s), {
      wrapper: RechartsStoreProvider,
    });
    expect(result()).not.toBeUndefined();
  });

  it("should update after an action changes the state", () => {
    const { result } = renderHook(
      () => {
        const store = useAppStore();
        const chartData = useAppSelector((s) => s.chartData.chartData);
        return { store, chartData };
      },
      { wrapper: RechartsStoreProvider },
    );

    expect(result.chartData()).toBeUndefined();

    result.store?.actions.chartData.setChartData([]);
    flush();

    expect(result.chartData()).toEqual([]);
  });
});

describe("useAppStateReader", () => {
  it("should return a function that returns undefined when used outside of the store context", () => {
    const { result } = renderHook(() => useAppStateReader());
    expect(result()).toBeUndefined();
  });

  it("should not throw an error when used outside of the store context", () => {
    expect(() => renderHook(() => useAppStateReader()()).result).not.toThrow();
  });

  it("should return a function that reads the current state when inside the store provider", () => {
    const { result } = renderHook(() => useAppStateReader(), { wrapper: RechartsStoreProvider });
    expect(result()).not.toBeUndefined();
  });

  it("should read the latest state on demand without subscribing to updates", () => {
    const computeSpy = vi.fn();
    const { result } = renderHook(
      () => {
        const store = useAppStore();
        const readState = createMemo(() => {
          computeSpy();
          return useAppStateReader();
        });
        return { store, readState };
      },
      { wrapper: RechartsStoreProvider },
    );

    expect(computeSpy).toHaveBeenCalledTimes(1);
    expect(result.readState()()?.chartData.chartData).toBe(undefined);

    result.store?.actions.chartData.setChartData([{ value: 1 }]);
    flush();

    // The reader is not subscribed, so the store update must not run the memo again...
    expect(computeSpy).toHaveBeenCalledTimes(1);
    // ...but calling it afterwards must still return the latest state.
    expect(result.readState()()?.chartData.chartData).toEqual([{ value: 1 }]);
  });
});

describe("useAppStore", () => {
  it("should return undefined and not throw when used outside the store context", () => {
    const { result } = renderHook(() => useAppStore());
    expect(result).toBeUndefined();
  });

  it("should expose slice actions when inside the store provider", () => {
    const { result } = renderHook(() => useAppStore(), { wrapper: RechartsStoreProvider });
    expect(result).not.toBeUndefined();
    expect(typeof result?.actions.chartData.setChartData).toBe("function");
  });
});
