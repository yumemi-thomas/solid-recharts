// The port's counterpart of recharts 3.11.3 scripts/verify-exports.test.ts: the main entry exports
// everything that the main entry of the pinned recharts exports, under the same names.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as publicApi from "../src";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

/** Reads the exported names of an index file that has only `export { … } from` statements. */
function readExports(path: string): { values: string[]; types: string[] } {
  const source = readFileSync(resolve(REPO_ROOT, path), "utf8").replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    "",
  );
  const values: string[] = [];
  const types: string[] = [];
  for (const [, typeKeyword, list = ""] of source.matchAll(/export (type )?\{([^}]*)\}/g)) {
    const names = list
      .split(",")
      .map((name) => name.trim().split(" as ").at(-1) ?? "")
      .filter((name) => name !== "");
    (typeKeyword == null ? values : types).push(...names);
  }
  return { values: values.sort(), types: types.sort() };
}

const upstream = readExports("vendor/recharts-reference/src/index.ts");
const port = readExports("packages/solid-recharts/src/index.ts");

const without = (names: ReadonlyArray<string>, excluded: ReadonlyArray<string>): string[] =>
  names.filter((name) => !excluded.includes(name));

describe("public exports", () => {
  it("reads every runtime export from the index file", () => {
    expect(Object.keys(publicApi).sort()).toEqual(port.values);
  });

  it("exports every value that recharts exports, except the React-only ones", () => {
    // `Customized` clones elements. Charts render plain components, so it is not ported.
    expect(without(upstream.values, port.values)).toEqual(["Customized"]);
  });

  it("exports every type that recharts exports, except those without a counterpart", () => {
    // The mouse handlers of Radar take DOM events only, so there are no internal props to name.
    expect(without(upstream.types, port.types)).toEqual(["CustomizedProps", "InternalRadarProps"]);
  });

  it("adds only the known values on top of recharts", () => {
    expect(without(port.values, upstream.values)).toEqual([
      "CartesianLabelContextProvider",
      "CartesianLabelFromLabelProp",
      "Cursor",
      "FunnelTrapezoid",
      "LabelListFromLabelProp",
      "PolarLabelContextProvider",
      "PolarLabelFromLabelProp",
      "defaultCurveProps",
      "defaultFunnelShape",
      "getPath",
      "useResponsiveContainerContext",
      "useXAxis",
      "useYAxis",
    ]);
  });
});
