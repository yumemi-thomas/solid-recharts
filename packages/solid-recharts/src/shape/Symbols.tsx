/**
 * @fileOverview Symbols
 *
 * Ported from recharts 3.8.1 src/shape/Symbols.tsx (commit 7a23854).
 * Pure d3-shape symbol math copied verbatim. Solid deviations: `className` →
 * `class` (Omit the wide SVG `class`); destructuring defaults → `?? default`
 * accessors; `clsx` → `class={[...]}`; `return null` → `<Show>`; the
 * `registerSymbol` static is attached via `Object.assign` (no `as`).
 */
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { Show, omit, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsFill } from "../fill/RechartsFill";
import { getShapeBounds, useShapeFill } from "../fill/fillDefinitions";
import type { SymbolType as D3SymbolType } from "d3-shape";
import {
  symbol as shapeSymbol,
  symbolCircle,
  symbolCross,
  symbolDiamond,
  symbolSquare,
  symbolStar,
  symbolTriangle,
  symbolWye,
} from "../vendor/d3-shape";
import { SymbolType } from "../util/types";
import { isNumber, upperFirst } from "../util/DataUtils";
import { svgPropertiesAndEvents } from "../util/svgPropertiesAndEvents";

export type SizeType = "area" | "diameter";

interface SymbolFactory {
  [type: string]: D3SymbolType;
}

const symbolFactories: SymbolFactory = {
  symbolCircle,
  symbolCross,
  symbolDiamond,
  symbolSquare,
  symbolStar,
  symbolTriangle,
  symbolWye,
};
const RADIAN = Math.PI / 180;

const getSymbolFactory = (type: SymbolType): D3SymbolType => {
  const name = `symbol${upperFirst(type)}`;

  return symbolFactories[name] || symbolCircle;
};

const calculateAreaSize = (size: number, sizeType: SizeType, type: SymbolType): number => {
  if (sizeType === "area") {
    return size;
  }

  switch (type) {
    case "cross":
      return (5 * size * size) / 9;
    case "diamond":
      return (0.5 * size * size) / Math.sqrt(3);
    case "square":
      return size * size;
    case "star": {
      const angle = 18 * RADIAN;

      return 1.25 * size * size * (Math.tan(angle) - Math.tan(angle * 2) * Math.tan(angle) ** 2);
    }
    case "triangle":
      return (Math.sqrt(3) * size * size) / 4;
    case "wye":
      return ((21 - 10 * Math.sqrt(3)) * size * size) / 8;
    default:
      return (Math.PI * size * size) / 4;
  }
};

/**
 * Returns how far a symbol reaches horizontally from its center, in pixels.
 * Useful to connect a line to the edge of a symbol, because most symbols are narrower than their size.
 *
 * @param type symbol type
 * @param size symbol size, interpreted according to `sizeType`
 * @param sizeType how to interpret `size`
 * @returns the largest horizontal distance of the symbol outline from its center
 */
export function getSymbolHalfWidth(type: SymbolType, size: number, sizeType: SizeType): number {
  let halfWidth = 0;
  const track = (x: number) => {
    halfWidth = Math.max(halfWidth, Math.abs(x));
  };
  // d3 symbols draw themselves through a canvas-like path context; we only need the x coordinates
  const context = {
    moveTo: track,
    lineTo: track,
    closePath: () => {},
    arc: (x: number, _y: number, r: number) => track(Math.abs(x) + r),
    bezierCurveTo: (_x1: number, _y1: number, _x2: number, _y2: number, x: number) => track(x),
    quadraticCurveTo: (_x1: number, _y1: number, x: number) => track(x),
    arcTo: (_x1: number, _y1: number, x2: number) => track(x2),
    rect: (x: number, _y: number, w: number) => {
      track(x);
      track(x + w);
    },
    ellipse: (x: number, _y: number, radiusX: number) => track(Math.abs(x) + radiusX),
  };
  getSymbolFactory(type).draw(context, calculateAreaSize(size, sizeType, type));
  return halfWidth;
}

export interface InnerSymbolsProp {
  /**
   * The fill of the symbol. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * Set the `color` of the fill object: there is no theme color to fall back to.
   *
   * @since 3.11
   * @example <Symbols fill={{ color: "blue", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  class?: string;
  type?: SymbolType;
  cx?: number;
  cy?: number;
  width?: number;
  height?: number;
  size?: number;
  sizeType?: SizeType;
  /** A data row's `name` rides through onto the symbol (recharts spreads `...entry`). */
  name?: string | number;
}

export type SymbolsProps = Omit<
  CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
  "type" | "class" | "fill"
> &
  InnerSymbolsProp;

const registerSymbol = (key: string, factory: D3SymbolType): void => {
  symbolFactories[`symbol${upperFirst(key)}`] = factory;
};

/**
 * The approximate size of a symbol, for the definition of its fill object.
 * @param size the `size` prop
 * @param sizeType the `sizeType` prop
 */
function getSymbolBounds(size: number | undefined, sizeType: SizeType | undefined) {
  const actualSize = size ?? 64;
  // an area of `size` fits roughly in a square of its square root
  const side = sizeType === "diameter" ? actualSize : Math.sqrt(actualSize);
  return getShapeBounds(side, side);
}

/** True if Symbols with these props draws its path: its center and size are numbers (recharts Symbols.tsx). */
export const isSymbolDrawn = (symbol: Pick<SymbolsProps, "cx" | "cy" | "size">): boolean =>
  isNumber(symbol.cx) && isNumber(symbol.cy) && isNumber(symbol.size ?? 64);

/** The fill of a symbol, and the path it draws. */
const createSymbol = (props: SymbolsProps) => {
  const type = (): SymbolType => props.type ?? "circle";
  const size = (): number => props.size ?? 64;
  const sizeType = (): SizeType => props.sizeType ?? "area";

  // Runtime guard: despite the type, `type` can be anything at runtime
  // (https://github.com/recharts/recharts/issues/6197); fall back to 'circle'.
  const realType = (): SymbolType => (typeof type() === "string" ? type() : "circle");

  const getPath = (): string | undefined => {
    const symbolFactory = getSymbolFactory(realType());
    const symbol = shapeSymbol()
      .type(symbolFactory)
      .size(calculateAreaSize(size(), sizeType(), realType()));

    const s = symbol();
    if (s === null) {
      return undefined;
    }
    return s;
  };

  const fill = useShapeFill(
    () => props.fill,
    () => getSymbolBounds(props.size, props.sizeType),
  );
  const rest = omit(props, "class", "type", "size", "sizeType");
  const passthrough = (): Record<string, unknown> => ({
    ...rest,
    fill: fill.paint(),
    type: type(),
    size: size(),
    sizeType: sizeType(),
  });

  const Path = (): JSX.Element => (
    <path
      {...svgPropertiesAndEvents(passthrough())}
      class={["recharts-symbols", props.class]}
      transform={`translate(${props.cx}, ${props.cy})`}
      d={getPath()}
    />
  );

  return { fill, Path };
};

/**
 * Renders a symbol from a set of predefined shapes.
 */
const SymbolsComponent = (props: SymbolsProps): JSX.Element => {
  const symbol = createSymbol(props);
  return (
    <>
      {symbol.fill.renderDefinition()}
      <Show when={isSymbolDrawn(props)}>
        <symbol.Path />
      </Show>
    </>
  );
};

/**
 * Symbols that the caller has checked with `isSymbolDrawn`. It draws the same elements as `Symbols`,
 * fixed when it mounts: the path, after the `<defs>` of its fill if the fill is a fill object then. The
 * caller mounts a new one when the fill changes between a color and a fill object.
 */
export const DrawnSymbols = (props: SymbolsProps): JSX.Element => {
  const symbol = createSymbol(props);
  const definition = untrack(symbol.fill.hasDefinition) ? <symbol.fill.Definition /> : undefined;
  return (
    <>
      {definition}
      <symbol.Path />
    </>
  );
};

export const Symbols = Object.assign(SymbolsComponent, { registerSymbol });
