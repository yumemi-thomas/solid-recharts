// Not a recharts spec: the per-item selection the series with an active shape read.
import { describe, expect, it } from "vitest";
import { createRoot, createSignal, flush } from "solid-js";
import { createSelection } from "../../src/util/createSelection";

describe("createSelection", () => {
  it("is true for the selected key only, and follows the selection", () => {
    const [key, setKey] = createSignal<string | null>(null);
    const { selected, dispose } = createRoot((disposeRoot) => ({
      selected: createSelection(key),
      dispose: disposeRoot,
    }));
    flush();
    expect(selected["0"]).toBeUndefined();
    setKey("0");
    flush();
    expect(selected["0"]).toBe(true);
    setKey("2");
    flush();
    expect(selected["0"]).toBeUndefined();
    expect(selected["2"]).toBe(true);
    setKey(null);
    flush();
    expect(selected["2"]).toBeUndefined();
    expect(Object.keys(selected)).toEqual([]);
    dispose();
  });
});
