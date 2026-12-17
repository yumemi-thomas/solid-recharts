// Ported from recharts 3.11.3 src/fill/fillDefinitions.tsx.
// Deviations: hooks take getters and return accessors; `definition` nodes become render functions
// (a Solid element is a DOM node, so it can only be placed once); `FillObjectPaint` becomes
// {@link useShapeFill}, so that a shape stays one component whatever its `fill` is.
import { type Accessor, createMemo, For, Show } from "solid-js";
import { Dynamic, type JSX } from "@solidjs/web";
import { useUniqueId } from "../util/useUniqueId";
import { shallowEqualItems } from "../util/ShallowEqual";
import type {
  RechartsFill,
  RechartsFillDefinition,
  RechartsFillDefinitionProps,
  RechartsLinearGradient,
  RechartsPattern,
} from "./RechartsFill";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { getEffectivePageBackground } from "../theme/pageBackground";
import { getThemeFillObject, isReactiveObject } from "../theme/themeFill";

type FillBounds = RechartsFillDefinitionProps["bounds"];

const DEFAULT_PATTERN_OPACITY = 0.5;

/**
 * How many pattern tiles at least fit across a small painted area.
 * Fewer tiles would not read as a pattern.
 */
const MIN_TILES_ACROSS = 3;

/**
 * Returns how much a pattern scales its tiles, so that at least {@link MIN_TILES_ACROSS} of them fit across the
 * painted area. Tiles only get smaller: a large area keeps the tile size of the pattern.
 * @param bounds the size of the painted area, if it is known
 * @param tileSize the larger side of the tile
 */
function getTileScale(bounds: FillBounds, tileSize: number): number {
  if (bounds == null || tileSize <= 0) {
    return 1;
  }
  return Math.min(1, Math.min(bounds.width, bounds.height) / MIN_TILES_ACROSS / tileSize);
}

/**
 * Returns the `fill` attribute that references a fill definition.
 * @param id the id given to the definition
 */
export function getFillUrl(id: string): string {
  return `url(#${id})`;
}

/**
 * Turns a {@link RechartsPattern} into a fill definition: a repeating texture over the base color.
 * The texture defaults to the `pageBackground` color from the theme, or white when no theme is set.
 *
 * Call it outside of components, so that the definition stays the same.
 *
 * @example
 * const stripes = pattern(patterns.diagonal);
 * <Bar dataKey="uv" fill={{ definition: stripes }} />
 *
 * @param value the pattern to draw
 * @returns a component to use as the `definition` of a {@link RechartsFill}
 * @since 3.11
 * @public
 */
export function pattern(value: RechartsPattern): RechartsFillDefinition {
  const paths = typeof value.path === "string" ? [value.path] : value.path;
  const isStroked = value.strokeWidth != null;

  function PatternDefinition(props: RechartsFillDefinitionProps): JSX.Element {
    const theme = useRechartsTheme();
    const textureColor = (): string => value.color ?? getEffectivePageBackground(theme()) ?? "#fff";
    const transform = (): string | undefined => {
      const tileScale = getTileScale(props.bounds, Math.max(value.width, value.height));
      const transforms: Array<string> = [];
      if (value.rotation != null && value.rotation !== 0) {
        transforms.push(`rotate(${value.rotation})`);
      }
      if (tileScale !== 1) {
        transforms.push(`scale(${tileScale})`);
      }
      return transforms.length > 0 ? transforms.join(" ") : undefined;
    };
    return (
      <pattern
        id={props.id}
        width={value.width}
        height={value.height}
        patternUnits="userSpaceOnUse"
        patternTransform={transform()}
      >
        {/* Without a base color, the tile paints like a shape without a fill: in the SVG default color */}
        <rect width={value.width} height={value.height} fill={props.color} />
        <g opacity={value.opacity ?? DEFAULT_PATTERN_OPACITY}>
          <For each={paths}>
            {(d) => (
              <path
                d={d}
                fill={isStroked ? "none" : textureColor()}
                stroke={isStroked ? textureColor() : "none"}
                stroke-width={value.strokeWidth}
              />
            )}
          </For>
        </g>
      </pattern>
    );
  }
  return PatternDefinition;
}

/**
 * Turns a {@link RechartsLinearGradient} into a fill definition. Stops without a color use the base color.
 *
 * Call it outside of components, so that the definition stays the same.
 *
 * @example
 * const fade = linearGradient(gradients.fadeDown);
 * <Bar dataKey="uv" fill={{ definition: fade }} />
 *
 * @param gradient the gradient to draw
 * @returns a component to use as the `definition` of a {@link RechartsFill}
 * @since 3.11
 * @public
 */
export function linearGradient(gradient: RechartsLinearGradient): RechartsFillDefinition {
  function LinearGradientDefinition(props: RechartsFillDefinitionProps): JSX.Element {
    return (
      <linearGradient
        id={props.id}
        x1={gradient.x1 ?? 0}
        y1={gradient.y1 ?? 0}
        x2={gradient.x2 ?? 0}
        y2={gradient.y2 ?? 1}
      >
        <For each={gradient.stops}>
          {(stop) => (
            <stop
              offset={stop.offset}
              stop-color={stop.color ?? props.color}
              stop-opacity={stop.opacity}
            />
          )}
        </For>
      </linearGradient>
    );
  }
  return LinearGradientDefinition;
}

/**
 * Splits the `fill` prop of a graphical item into the base color, and the fill object if there is one.
 * A fill object without `color` gives no color of its own, so the item keeps the theme colors.
 * @param fill the `fill` prop
 */
export function splitFill(fill: string | RechartsFill | undefined): {
  color: string | undefined;
  fillObject: RechartsFill | undefined;
} {
  if (fill == null || typeof fill === "string") {
    return { color: fill, fillObject: undefined };
  }
  return { color: fill.color, fillObject: fill };
}

/**
 * DOM id of the fill definition of a graphical item.
 * @param id id of the graphical item
 */
export function getSeriesFillId(id: string): string {
  return `${id}-fill`;
}

/**
 * Renders the definition of a fill object. Render it inside `<defs>`.
 */
export function FillObjectDefinition(props: {
  id: string;
  fillObject: RechartsFill;
  color: string | undefined;
  /**
   * The size of the area the definition paints, if it paints one area of known size.
   */
  bounds?: FillBounds;
}): JSX.Element {
  return (
    <Dynamic
      component={props.fillObject.definition}
      id={props.id}
      color={props.color}
      bounds={props.bounds}
    />
  );
}

const entryFillCache = new WeakMap<object, RechartsFill>();

/**
 * Returns true if the value can be rendered as a component.
 * @param value the `definition` from a data entry
 */
function isDefinitionComponent(value: unknown): value is RechartsFillDefinition {
  return typeof value === "function";
}

/**
 * Reads the `fill` of a data entry, which can be a color string or a fill object.
 * Data entries have no types, so this checks that an object has a `definition` before treating it as a fill object.
 * Anything else counts as no fill.
 * @param entry the data entry, possibly merged with the props of its Cell
 */
export function readEntryFill(entry: unknown): {
  color: string | undefined;
  fillObject: RechartsFill | undefined;
} {
  if (entry == null || typeof entry !== "object" || !("fill" in entry)) {
    return { color: undefined, fillObject: undefined };
  }
  const { fill } = entry;
  if (typeof fill === "string") {
    return { color: fill, fillObject: undefined };
  }
  if (fill == null || typeof fill !== "object") {
    return { color: undefined, fillObject: undefined };
  }
  const cached = entryFillCache.get(fill);
  if (cached != null) {
    return { color: cached.color, fillObject: cached };
  }
  const definition = "definition" in fill ? fill.definition : undefined;
  if (!isDefinitionComponent(definition)) {
    return { color: undefined, fillObject: undefined };
  }
  const color = "color" in fill && typeof fill.color === "string" ? fill.color : undefined;
  // the same data entry gives the same fill object, so that it stays stable
  const fillObject: RechartsFill = { color, definition };
  if (!isReactiveObject(fill)) {
    entryFillCache.set(fill, fillObject);
  }
  return { color, fillObject };
}

/**
 * DOM id of the fill definition of one data entry of a graphical item.
 * @param id id of the graphical item
 * @param index index of the data entry
 */
export function getEntryFillId(id: string, index: number): string {
  return `${id}-fill-${index}`;
}

/**
 * Returns the item without the fill object that its data entry may have spread into it.
 * The item keeps the color of the fill object, or no `fill` at all, so that it takes the fill of the graphical item.
 * Shapes never get a fill object, only colors and `url(#…)` references.
 * @param item the item computed from the data entry, with the entry spread into it
 * @param entry the data entry, possibly merged with the props of its Cell
 */
export function withEntryFillColor<T extends object>(item: T, entry: unknown): T {
  const { color, fillObject } = readEntryFill(entry);
  if (fillObject == null) {
    return item;
  }
  if (color != null) {
    return { ...item, fill: color };
  }
  const itemWithoutFill = { ...item };
  Reflect.deleteProperty(itemWithoutFill, "fill");
  return itemWithoutFill;
}

/**
 * Renders the definitions of the data entries that have their own fill object. Render it inside `<defs>`.
 */
export function EntryFillDefinitions(props: {
  /**
   * id of the graphical item
   */
  id: string;
  entries: ReadonlyArray<{ index: number; payload: unknown; color: string | undefined }>;
}): JSX.Element {
  // The entries with a fill object of their own, found in one pass as recharts maps them; each definition is
  // keyed by its entry index (`key={index}`, fillDefinitions.tsx:260-267).
  const definitions = createMemo(
    () =>
      props.entries.flatMap((entry) => {
        const { fillObject } = readEntryFill(entry.payload);
        return fillObject == null ? [] : [{ index: entry.index, fillObject, color: entry.color }];
      }),
    { equals: shallowEqualItems },
  );
  return (
    <For each={definitions()} keyed={(definition) => definition.index}>
      {(definition) => (
        <FillObjectDefinition
          id={getEntryFillId(props.id, definition().index)}
          fillObject={definition().fillObject}
          color={definition().color}
        />
      )}
    </For>
  );
}

/**
 * Returns true if any of the data entries has its own fill object.
 * @param payloads the data entries
 */
export function hasEntryFillObjects(payloads: ReadonlyArray<unknown>): boolean {
  return payloads.some((payload) => readEntryFill(payload).fillObject != null);
}

/**
 * Returns the fill object a data entry paints with: its own, or none if it has its own color,
 * or else the fill object of its graphical item.
 * @param payload the data entry, possibly merged with the props of its Cell
 * @param seriesFillObject the fill object of the graphical item
 */
export function getEntryFillObject(
  payload: unknown,
  seriesFillObject: RechartsFill | undefined,
): RechartsFill | undefined {
  const { color, fillObject } = readEntryFill(payload);
  if (fillObject != null) {
    return fillObject;
  }
  return color == null ? seriesFillObject : undefined;
}

/**
 * Returns the fill object of a data entry in a graphical item that takes one theme entry per data entry,
 * like Pie and Funnel: the entry's own fill object, else the item's fill object, else the theme definition.
 * An entry with its own color, or an item with its own colors, doesn't take the theme definition.
 *
 * @param payload the data entry, possibly merged with the props of its Cell
 * @param index index of the data entry
 * @param seriesFillObject the fill object of the graphical item
 * @param themeFillObjects the fill object of each theme entry, from {@link useThemeFillObjects}
 * @param seriesHasOwnColors true if the graphical item sets its own colors
 */
export function getIndexedEntryFillObject(
  payload: unknown,
  index: number,
  seriesFillObject: RechartsFill | undefined,
  themeFillObjects: ReadonlyArray<RechartsFill | undefined>,
  seriesHasOwnColors: boolean,
): RechartsFill | undefined {
  const { color, fillObject } = readEntryFill(payload);
  if (fillObject != null) {
    return fillObject;
  }
  if (color != null) {
    return undefined;
  }
  if (seriesFillObject != null) {
    return seriesFillObject;
  }
  if (themeFillObjects.length === 0 || seriesHasOwnColors) {
    return undefined;
  }
  return themeFillObjects[index % themeFillObjects.length];
}

/**
 * Yields the fill object of each theme entry, or undefined for an entry that fills with a color.
 * The array stays the same as long as the theme stays the same. Empty without a theme.
 */
export function useThemeFillObjects(): Accessor<ReadonlyArray<RechartsFill | undefined>> {
  const theme = useRechartsTheme();
  return createMemo(() =>
    (theme()?.graphicalItems ?? []).map((style) => getThemeFillObject(style.fill)),
  );
}

/**
 * The paint of one fill, see {@link useFillPaint}.
 */
export type FillPaint = {
  /** For the `fill` attribute: the color, or the `url(#…)` of the definition. */
  paint: Accessor<string | undefined>;
  /** For everything that needs a plain color. */
  color: Accessor<string | undefined>;
  /** True if there is a definition to render. */
  hasDefinition: Accessor<boolean>;
  /**
   * Renders the definition, or nothing for a plain color. Call it once, inside `<defs>`.
   * Pass a getter if the size of the painted area is known only later than the hook call.
   */
  renderDefinition: (getPaintedBounds?: Accessor<FillBounds>) => JSX.Element;
};

/**
 * The paint of one fill in a component that isn't a graphical item, like a ReferenceArea or a grid.
 * Makes a unique id for the definition.
 *
 * @example
 * const background = useFillPaint(() => props.fill ?? themeFillObject(), () => themeProps().fill, "recharts-grid-fill");
 * <Show when={background.hasDefinition()}><defs>{background.renderDefinition()}</defs></Show>
 * <rect fill={background.paint()} />
 *
 * @param getFill the `fill` prop: a color, or a fill object
 * @param getFallbackColor the color to use when the fill has no color of its own, for example from the theme
 * @param idPrefix prefix of the unique id
 * @param getBounds the size of the painted area, if it is known when calling the hook
 */
export function useFillPaint(
  getFill: Accessor<string | RechartsFill | undefined>,
  getFallbackColor: Accessor<string | undefined>,
  idPrefix: string,
  getBounds?: Accessor<FillBounds>,
): FillPaint {
  const id = useUniqueId(idPrefix);
  const fillObject = (): RechartsFill | undefined => splitFill(getFill()).fillObject;
  const color = (): string | undefined => splitFill(getFill()).color ?? getFallbackColor();
  return {
    color,
    paint: () => (fillObject() == null ? color() : getFillUrl(id)),
    hasDefinition: () => fillObject() != null,
    renderDefinition: (getPaintedBounds = getBounds) => (
      <Show when={fillObject()}>
        {(fill) => (
          <FillObjectDefinition
            id={id}
            fillObject={fill()}
            color={color()}
            bounds={getPaintedBounds?.()}
          />
        )}
      </Show>
    ),
  };
}

/**
 * The paints of a list of fills, like the stripes of a grid. Each fill object gets its own definition.
 *
 * @param getFills the fills: colors or fill objects
 * @param idPrefix prefix of the unique ids
 * @returns `paints` for the `fill` attributes, by index, `hasDefinitions`, which is false without fill objects,
 * and `renderDefinitions` to call once, inside `<defs>`
 */
export function useFillPaints(
  getFills: Accessor<ReadonlyArray<string | RechartsFill> | undefined>,
  idPrefix: string,
): {
  paints: Accessor<Array<string>>;
  hasDefinitions: Accessor<boolean>;
  renderDefinitions: () => JSX.Element;
} {
  const id = useUniqueId(idPrefix);
  const paints = createMemo(() =>
    (getFills() ?? []).map((fill, index) =>
      typeof fill === "string" ? fill : getFillUrl(`${id}-${index}`),
    ),
  );
  return {
    paints,
    hasDefinitions: () => (getFills() ?? []).some((fill) => typeof fill !== "string"),
    renderDefinitions: () => (
      <For each={getFills() ?? []} keyed={false}>
        {(fill, index) => (
          <Show when={splitFill(fill()).fillObject}>
            {(fillObject) => (
              <FillObjectDefinition
                id={`${id}-${index}`}
                fillObject={fillObject()}
                color={fillObject().color}
              />
            )}
          </Show>
        )}
      </For>
    ),
  };
}

/**
 * Returns bounds of the given size, or undefined if a side is not a positive number.
 * @param width width of the painted area
 * @param height height of the painted area
 */
export function getShapeBounds(width: unknown, height: unknown): FillBounds {
  if (typeof width !== "number" || typeof height !== "number" || !(width > 0) || !(height > 0)) {
    return undefined;
  }
  return { width, height };
}

/**
 * The fill of a shape component, like Rectangle or Dot, whose `fill` can be a fill object.
 * The unique id is made only for a fill object, so plain colors cost no id.
 *
 * @param getFill the `fill` prop of the shape
 * @param getBounds the size of the shape, if the shape knows it
 * @returns `paint` for the `fill` attribute, and `renderDefinition` to place right before the shape:
 * it renders the definition in its own `<defs>`, or nothing for a plain color. `hasDefinition` and
 * `Definition` are for a shape whose elements are fixed when it mounts: `Definition` is the `<defs>`
 * element, for a fill that is a fill object.
 */
export function useShapeFill(
  getFill: Accessor<string | RechartsFill | undefined>,
  getBounds?: Accessor<FillBounds>,
): {
  paint: Accessor<string | undefined>;
  hasDefinition: Accessor<boolean>;
  Definition: () => JSX.Element;
  renderDefinition: () => JSX.Element;
} {
  let id: string | undefined;
  const getId = (): string => {
    id ??= useUniqueId("recharts-shape-fill");
    return id;
  };
  const hasDefinition = (): boolean => splitFill(getFill()).fillObject != null;
  const Definition = (): JSX.Element => (
    <defs>
      <Show when={splitFill(getFill()).fillObject}>
        {(fillObject) => (
          <FillObjectDefinition
            id={getId()}
            fillObject={fillObject()}
            color={fillObject().color}
            bounds={getBounds?.()}
          />
        )}
      </Show>
    </defs>
  );
  return {
    paint: () => {
      const { color, fillObject } = splitFill(getFill());
      return fillObject == null ? color : getFillUrl(getId());
    },
    hasDefinition,
    Definition,
    renderDefinition: () => (
      <Show when={splitFill(getFill()).fillObject}>
        {(fillObject) => (
          <defs>
            <FillObjectDefinition
              id={getId()}
              fillObject={fillObject()}
              color={fillObject().color}
              bounds={getBounds?.()}
            />
          </defs>
        )}
      </Show>
    ),
  };
}
