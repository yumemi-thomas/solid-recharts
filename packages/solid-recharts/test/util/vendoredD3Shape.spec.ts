// Not a recharts port. solid-recharts vendors the d3-shape modules it uses (src/vendor/d3-shape, see its README)
// instead of importing the package's single-file bundle. These are the modules recharts gets from
// `victory-vendor/d3-shape`, so they must draw exactly what the d3-shape package draws.
import * as d3 from "d3-shape";
import type { CurveFactory, SymbolType } from "d3-shape";
import { describe, expect, it } from "vitest";
import * as vendored from "../../src/vendor/d3-shape";

type Point = { x: number; y: number | null };

const points: ReadonlyArray<Point> = [
  { x: 0, y: 10 },
  { x: 13.5, y: 42.25 },
  { x: 27, y: null },
  { x: 40, y: 7 },
  { x: 55.125, y: 70 },
  { x: 71, y: 33.3333 },
  { x: 90, y: 33.3333 },
];

const curves: ReadonlyArray<[string, CurveFactory, CurveFactory]> = [
  ["basis", vendored.curveBasis, d3.curveBasis],
  ["basisClosed", vendored.curveBasisClosed, d3.curveBasisClosed],
  ["basisOpen", vendored.curveBasisOpen, d3.curveBasisOpen],
  ["bumpX", vendored.curveBumpX, d3.curveBumpX],
  ["bumpY", vendored.curveBumpY, d3.curveBumpY],
  ["linear", vendored.curveLinear, d3.curveLinear],
  ["linearClosed", vendored.curveLinearClosed, d3.curveLinearClosed],
  ["monotoneX", vendored.curveMonotoneX, d3.curveMonotoneX],
  ["monotoneY", vendored.curveMonotoneY, d3.curveMonotoneY],
  ["natural", vendored.curveNatural, d3.curveNatural],
  ["step", vendored.curveStep, d3.curveStep],
  ["stepAfter", vendored.curveStepAfter, d3.curveStepAfter],
  ["stepBefore", vendored.curveStepBefore, d3.curveStepBefore],
];

const symbols: ReadonlyArray<[string, SymbolType, SymbolType]> = [
  ["circle", vendored.symbolCircle, d3.symbolCircle],
  ["cross", vendored.symbolCross, d3.symbolCross],
  ["diamond", vendored.symbolDiamond, d3.symbolDiamond],
  ["square", vendored.symbolSquare, d3.symbolSquare],
  ["star", vendored.symbolStar, d3.symbolStar],
  ["triangle", vendored.symbolTriangle, d3.symbolTriangle],
  ["wye", vendored.symbolWye, d3.symbolWye],
];

const defined = (p: Point): boolean => p.y != null;
const x = (p: Point): number => p.x;
const y = (p: Point): number => p.y ?? 0;

describe("the vendored d3-shape modules", () => {
  it.each(curves)("draw a %s line as d3-shape does", (_name, vendoredCurve, packageCurve) => {
    const expected = d3.line<Point>().x(x).y(y).defined(defined).curve(packageCurve)(points);
    expect(expected).toBeTruthy();
    expect(vendored.line<Point>().x(x).y(y).defined(defined).curve(vendoredCurve)(points)).toBe(
      expected,
    );
  });

  it.each(curves)("draw a %s area as d3-shape does", (_name, vendoredCurve, packageCurve) => {
    const expected = d3.area<Point>().x(x).y0(100).y1(y).defined(defined).curve(packageCurve)(
      points,
    );
    expect(expected).toBeTruthy();
    expect(
      vendored.area<Point>().x(x).y0(100).y1(y).defined(defined).curve(vendoredCurve)(points),
    ).toBe(expected);
  });

  it.each(symbols)("draw a %s symbol as d3-shape does", (_name, vendoredType, packageType) => {
    for (const size of [0, 1, 64, 250.5]) {
      const expected = d3.symbol(packageType, size)();
      expect(expected).toBeTruthy();
      expect(vendored.symbol(vendoredType, size)()).toBe(expected);
    }
  });

  it.each([
    ["none", vendored.stackOffsetNone, d3.stackOffsetNone],
    ["expand", vendored.stackOffsetExpand, d3.stackOffsetExpand],
    ["silhouette", vendored.stackOffsetSilhouette, d3.stackOffsetSilhouette],
    ["wiggle", vendored.stackOffsetWiggle, d3.stackOffsetWiggle],
  ] as const)(
    "stack with the %s offset as d3-shape does",
    (_name, vendoredOffset, packageOffset) => {
      const data = [
        { a: 1, b: 4, c: -2 },
        { a: 3, b: 0, c: 5 },
        { a: 2.5, b: 7, c: 1 },
      ];
      const keys = ["a", "b", "c"];
      const expected = d3
        .stack<{ a: number; b: number; c: number }>()
        .keys(keys)
        .order(d3.stackOrderNone)
        .offset(packageOffset)(data);
      const actual = vendored
        .stack<{ a: number; b: number; c: number }>()
        .keys(keys)
        .order(vendored.stackOrderNone)
        .offset(vendoredOffset)(data);
      expect(actual).toEqual(expected);
      expect(actual.map((series) => series.key)).toEqual(keys);
    },
  );
});
