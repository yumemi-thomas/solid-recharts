// Ported from recharts 3.11.3 src/component/LabelList.tsx.
//
// LabelList renders one <Label> per entry of the context that the surrounding graphical item provides:
// CartesianLabelListEntry (a trapezoid viewBox) from Bar, Line, Area, Scatter, Funnel and Radar, or
// PolarLabelListEntry (a sector viewBox) from Pie and RadialBar.
//
// Solid deviations:
//  - Both contexts carry an accessor. Only a LabelList calls it, so a graphical item makes its entries
//    lazy (recharts #8162) with `createMemo(() => entries, { lazy: true })`: they are not built without
//    a LabelList, and all the LabelLists of the item share one result.
//  - element `content` (React.cloneElement) DROPPED; function `content` kept.
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createContext, createMemo, For, omit, Show, untrack, useContext } from "solid-js";
import type { Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  defaultLabelProps,
  getLabelContentProps,
  getLabelText,
  type LabelContentType,
  type LabelFormatter,
  type LabelPosition,
  type LabelText,
  type Props as LabelProps,
  Label,
  isLabelContentAFunction,
  isPolarViewBox,
} from "./Label";
import { cartesianViewBoxToTrapezoid } from "../context/chartLayoutContext";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { Layer } from "../container/Layer";
import { svgPropertiesAndEventsKeepCase } from "../util/svgPropertiesAndEvents";
import { getValueByDataKey } from "../util/ChartUtils";
import {
  CartesianViewBoxRequired,
  DataKey,
  PolarViewBoxRequired,
  TrapezoidViewBox,
} from "../util/types";
import { isNullish } from "../util/DataUtils";
import { reuseEqualItems, shallowEqual, shallowEqualItems } from "../util/ShallowEqual";
import {
  DrawnText,
  isRenderableText,
  isTextDrawn,
  type RenderableText,
  type TextBackgroundProps,
  type TextHaloProps,
} from "./Text";
import { type ZIndexable, ZIndexLayer } from "../zIndex/ZIndexLayer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { getLabelBackgroundZIndex, LabelZIndexProvider } from "../zIndex/labelBackgroundZIndex";
import {
  type GraphicalItemClipArea,
  useGraphicalItemClipArea,
} from "../cartesian/GraphicalItemClipPath";
import type { AxisId } from "../state/cartesianAxisSlice";
import {
  applyLabelTheme,
  DataLabelContextProvider,
  getAutomaticDataLabelFill,
  resolveLabelBackground,
  useDataLabelColors,
  useDataLabelThemeResolver,
} from "../theme/labelTheme";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { getEffectivePageBackground } from "../theme/pageBackground";

export interface LabelListEntry {
  /** What renders as the label content; if undefined, pulled from payload via dataKey. */
  value: unknown;
  /** The source data object for this entry. */
  payload: unknown;
  fill: string | undefined;
  /**
   * Index of the data entry that this label belongs to.
   * Some graphical items do not render every data entry (Bar skips bars without a size, for example),
   * so this can differ from the position of the entry in the list.
   * If undefined, the position in the list is the index.
   */
  originalDataIndex?: number;
}

/**
 * The viewBox properties are repeated as root props of the entry, so reading
 * `entry.x` or `entry.viewBox.x` is equivalent (kept for backward compatibility).
 */
export interface CartesianLabelListEntry extends LabelListEntry, TrapezoidViewBox {
  /** The bounding box of the graphical element this label attaches to (e.g. one Bar). */
  viewBox: TrapezoidViewBox;
  parentViewBox?: CartesianViewBoxRequired;
}

/**
 * Polar label-list entry (RadialBar / Pie): the viewBox is a polar sector, and
 * <Label> renders the curved `recharts-radial-bar-label` along the arc.
 */
export interface PolarLabelListEntry extends LabelListEntry {
  viewBox: PolarViewBoxRequired;
  parentViewBox?: PolarViewBoxRequired;
  clockWise?: boolean;
}

type LabelledPoint = { x: number | null; y: number | null; value?: unknown; payload?: unknown };

const pointEntries = new WeakMap<
  ReadonlyArray<LabelledPoint>,
  ReadonlyArray<CartesianLabelListEntry>
>();

/**
 * One entry with a zero-size viewBox per point of a Line or an Area. No parentViewBox: these labels can escape.
 * The entries of an array of points keep their identity when all LabelLists unmount and mount again.
 */
export function getPointLabelListEntries(
  points: ReadonlyArray<LabelledPoint> | null | undefined,
): ReadonlyArray<CartesianLabelListEntry> {
  if (points == null) {
    return [];
  }
  const known = pointEntries.get(points);
  if (known != null) {
    return known;
  }
  const entries = points.map((point): CartesianLabelListEntry => {
    const viewBox: TrapezoidViewBox = {
      x: point.x ?? 0,
      y: point.y ?? 0,
      width: 0,
      lowerWidth: 0,
      upperWidth: 0,
      height: 0,
    };
    return {
      ...viewBox,
      value: point.value,
      payload: point.payload,
      viewBox,
      parentViewBox: undefined,
      fill: undefined,
    };
  });
  pointEntries.set(points, entries);
  return entries;
}

interface LabelListProps extends ZIndexable {
  id?: string;
  /** Class applied to each rendered label (recharts `className`); spread onto Label. */
  class?: string;
  /**
   * The accessor function to get the value of each label. Ignored if `dataKey` is specified.
   * Its `index` is the index of the data entry that the label belongs to.
   */
  valueAccessor?: (
    entry: CartesianLabelListEntry | PolarLabelListEntry,
    index: number,
  ) => RenderableText;
  /**
   * The parameter to calculate the view box of label in radial charts. Accepted
   * for recharts prop parity; like the reference, it is NOT forwarded to the
   * per-entry Label (polar direction comes from the entry's viewBox).
   */
  clockWise?: boolean;
  /** How to extract each label's value from the data (overrides valueAccessor). */
  dataKey?: DataKey<unknown>;
  /** A render function for custom label content (element form is N/A — no cloneElement). */
  content?: LabelContentType;
  textBreakAll?: boolean;
  /** The position of label relative to the view box. */
  position?: LabelPosition;
  /** The offset to the specified "position". */
  offset?: number;
  /** Text rotation angle in degrees. @defaultValue 0 */
  angle?: number;
  /** Customize how content is serialized before rendering (returns renderable text). */
  formatter?: LabelFormatter;
  style?: JSX.CSSProperties;
  /**
   * Z-Index of this component and its children. The higher the value,
   * the more on top it will be rendered.
   * Components with higher zIndex will appear in front of components with lower zIndex.
   * If undefined or 0, the content is rendered in the default layer without portals.
   *
   * @since 3.4
   * @defaultValue 2000
   * @see {@link https://recharts.github.io/en-US/guide/zIndex/ Z-Index and layers guide}
   */
  zIndex?: number;
  /**
   * The text color of every label. It wins over the theme.
   *
   * Without it, and without a theme, each label takes the fill of its data entry, if there is one.
   *
   * With a theme, a `fill` in the theme's `graphicalItems[n].label.style` applies first.
   * Otherwise each label picks a color automatically:
   * - A label on top of a filled shape (Bar, Funnel, Pie, RadialBar) takes the `pageBackground` color,
   *   or the `typography` color if there is no page background.
   *   A shape with `fill="none"` or `transparent` is not filled, so its labels count as next to it.
   * - A label next to its shape, and every label of Line, Area, Radar and Scatter, takes the color of its shape.
   * - A label with a `background` or `halo` takes the color of its shape too.
   * - A label at an `{ x, y }` position takes the `typography` color.
   *
   * Custom `content` receives the resolved color as its `fill` prop.
   *
   * @see {@link https://recharts.github.io/en-US/guide/label-colors/ Label colors guide}
   * @example <LabelList position="inside" fill="#000" />
   */
  fill?: string;
  /**
   * Draws a rectangle behind each label, for example to keep labels readable on top of filled shapes.
   *
   * - `true` draws the background with the styles from the theme's `graphicalItems[n].label.background`.
   *   If neither sets a `fill`, the fill is the `pageBackground` color from the theme, or white when no theme is set.
   * - An object accepts SVG `<rect>` attributes such as `fill`, `stroke` and `rx`, and a `padding`.
   *   It is merged over the theme styles key by key.
   * - `false` draws no background, even if the theme turns backgrounds on.
   * - `undefined` uses the theme's `graphicalItems[n].label.background`, and draws no background without a theme.
   *
   * Each background is sized from its rendered label and follows curved label paths.
   * It is not drawn for custom `content`.
   *
   * In a chart, the rectangles render in a zIndex layer below the labels,
   * so overlapping labels never cover each other's text.
   *
   * @since 3.11
   * @example <LabelList position="inside" background />
   * @example <LabelList position="inside" background={{ fill: '#fff', rx: 2, padding: 4 }} />
   */
  background?: boolean | TextBackgroundProps;
  /**
   * Draws an outline around the letters of each label, as a lighter alternative to `background`.
   *
   * - `true` draws the halo with default styles.
   *   The stroke is the `pageBackground` color from the theme, or white when no theme is set.
   * - An object accepts `stroke`, `strokeWidth`, `strokeOpacity` and `strokeLinejoin` to set them explicitly.
   * - `false` or `undefined` draws no halo.
   *
   * Unlike `background`, a halo needs no measurement, works during server-side rendering, and works for
   * labels that follow a curved path (`insideStart`, `insideEnd` and `end` in polar charts).
   *
   * @since 3.11
   * @example <LabelList position="inside" halo />
   * @example <LabelList position="inside" halo={{ stroke: '#fff', strokeWidth: 4 }} />
   */
  halo?: boolean | TextHaloProps;
}

export type Props = Omit<
  CamelSvgProps<JSX.TextSVGAttributes<SVGTextElement>>,
  "children" | "class" | "fill" | "style"
> &
  LabelListProps;

/**
 * The type accepted for the `label` prop on graphical items:
 * - boolean: show/hide labels
 * - function: used as `<Label content={fn} />` (called once per data point)
 * - object: props passed to a LabelList
 *
 * @inline
 */
export type ImplicitLabelListType = boolean | LabelContentType | Props;

/**
 * LabelList props with the `position` key made explicit — recharts parity name.
 * (Upstream homes this in polar/Pie; the port homes it next to the Props it derives from.)
 */
export type LabelListPropsWithPosition = Props & { position: Props["position"] };

// `Array.isArray` widens `unknown` to `any[]`; this guard keeps the elements `unknown`.
const isUnknownArray = (value: unknown): value is ReadonlyArray<unknown> => Array.isArray(value);

const defaultAccessor = (entry: LabelListEntry): RenderableText => {
  const raw = entry.value;
  // Range values arrive as arrays; the label shows the last element.
  const val = isUnknownArray(raw) ? raw[raw.length - 1] : raw;
  return isRenderableText(val) ? val : undefined;
};

const CartesianLabelListContext = createContext<Accessor<
  ReadonlyArray<CartesianLabelListEntry> | undefined
> | null>(null);

export function CartesianLabelListContextProvider(props: {
  value: Accessor<ReadonlyArray<CartesianLabelListEntry> | undefined>;
  children: JSX.Element;
}): JSX.Element {
  // The accessor itself is stable for the provider's lifetime (it is the reactive part).
  return (
    <CartesianLabelListContext value={untrack(() => props.value)}>
      {props.children}
    </CartesianLabelListContext>
  );
}

const PolarLabelListContext = createContext<Accessor<
  ReadonlyArray<PolarLabelListEntry> | undefined
> | null>(null);

export function PolarLabelListContextProvider(props: {
  value: Accessor<ReadonlyArray<PolarLabelListEntry> | undefined>;
  children: JSX.Element;
}): JSX.Element {
  // The accessor itself is stable for the provider's lifetime (it is the reactive part).
  return (
    <PolarLabelListContext value={untrack(() => props.value)}>
      {props.children}
    </PolarLabelListContext>
  );
}

const LabelListClipAreaContext = createContext<Accessor<GraphicalItemClipArea | undefined> | null>(
  null,
);

/**
 * Graphical items that can be clipped (for example when an axis has `allowDataOverflow`) render this around their labels.
 * The labels are not clipped, because the label of a point on the edge of the domain is often drawn outside of the clip area.
 * Instead, LabelList skips the labels of elements that are completely outside of the clip area.
 */
export function SetLabelListClipArea(props: {
  xAxisId: AxisId;
  yAxisId: AxisId;
  children: JSX.Element;
}): JSX.Element {
  const clipArea = useGraphicalItemClipArea(
    () => props.xAxisId,
    () => props.yAxisId,
  );
  return <LabelListClipAreaContext value={clipArea}>{props.children}</LabelListClipAreaContext>;
}

function isInRange(start: number, size: number, areaStart: number, areaSize: number): boolean {
  const areaEnd = areaStart + areaSize;
  if (size === 0) {
    // A point exactly on the edge of the domain is inside, so that it keeps its label.
    return start >= areaStart && start <= areaEnd;
  }
  // A bar that only touches the edge from outside is not visible at all.
  return Math.max(start, start + size) > areaStart && Math.min(start, start + size) < areaEnd;
}

/**
 * The element of a label is a point (Line, Area), a rectangle (Bar), or the box of a symbol (Scatter).
 * The label is skipped if its element is outside of the clip area in one of the clipped dimensions.
 */
function isClippedAway(
  entry: CartesianLabelListEntry | PolarLabelListEntry,
  clipArea: GraphicalItemClipArea | undefined,
): boolean {
  if (clipArea == null || !("x" in entry)) {
    return false;
  }
  return (
    (clipArea.isXClipped && !isInRange(entry.x, entry.width, clipArea.x, clipArea.width)) ||
    (clipArea.isYClipped && !isInRange(entry.y, entry.height, clipArea.y, clipArea.height))
  );
}

/** Whether two values of a label entry are equal: the view boxes and a range value by their items. */
function entryValuesEqual(key: string, a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (key === "viewBox" || key === "parentViewBox") {
    return shallowEqual(a, b);
  }
  return key === "value" && Array.isArray(a) && Array.isArray(b) && shallowEqualItems(a, b);
}

/** Whether two props of a label are equal: arrays (a `class` list) by their items, objects (a style) by their keys. */
function labelValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (isUnknownArray(a) && isUnknownArray(b)) {
    return shallowEqualItems(a, b);
  }
  return typeof a === "object" && typeof b === "object" && shallowEqual(a, b);
}

function labelPropsEqual(a: object, b: object): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        labelValuesEqual(Reflect.get(a, key), Reflect.get(b, key)),
    )
  );
}

/**
 * Draws each label of a LabelList as a Text built from the props that custom `content` would receive,
 * or nothing if it returns undefined. A chart whose default labels are such a Text, with options of
 * its own (SunburstChart), provides it around its LabelList, so that its labels are built in one pass
 * like the built-in ones, instead of rendering a component for each label.
 */
export type LabelTextOf = (contentProps: LabelProps) => LabelText | undefined;

const LabelTextContext = createContext<LabelTextOf | null>(null);

export const LabelTextProvider = LabelTextContext;

/**
 * A label of the list: the props of its Label, and the Text that Label draws unless it has custom
 * `content`. The key is recharts' `label-${index}`; it changes when the text gains or loses its
 * background, which changes its root element.
 */
type LabelRow = { key: string; label: LabelProps; text: LabelText | undefined };

function labelRowsEqual(a: LabelRow, b: LabelRow): boolean {
  if (a.key !== b.key || !labelPropsEqual(a.label, b.label)) {
    return false;
  }
  if (a.text == null || b.text == null) {
    return a.text === b.text;
  }
  return (
    labelPropsEqual(a.text.attributes, b.text.attributes) &&
    labelPropsEqual(a.text.text, b.text.text)
  );
}

function labelEntriesEqual(a: object, b: object): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) {
    return false;
  }
  return keys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      entryValuesEqual(key, Reflect.get(a, key), Reflect.get(b, key)),
  );
}

/**
 * Renders a list of labels, one per entry that the surrounding graphical item provides.
 *
 * @consumes CartesianLabelListContext
 * @consumes PolarLabelListContext
 */
export function LabelList(props: Props): JSX.Element {
  const cartesianData = useContext(CartesianLabelListContext);
  const polarData = useContext(PolarLabelListContext);
  const clipArea = useContext(LabelListClipAreaContext);
  const resolveLabelTheme = useDataLabelThemeResolver();
  const theme = useRechartsTheme();
  const dataLabelColors = useDataLabelColors();
  const textOf = useContext(LabelTextContext);
  const pageBackground = createMemo(() => getEffectivePageBackground(theme()));
  // The items build their label entries anew on each change. An entry equal to the one at the same
  // position before is kept, so the labels whose entry did not change are not updated (F4).
  const entries = createMemo<
    ReadonlyArray<CartesianLabelListEntry | PolarLabelListEntry> | undefined
  >((previous) => {
    const list = cartesianData?.() ?? polarData?.();
    return list != null && list.length > 0
      ? reuseEqualItems(previous, list, labelEntriesEqual)
      : undefined;
  });
  const labelZIndex = createMemo(() => props.zIndex ?? DefaultZIndexes.label);
  const others = omit(
    props,
    "valueAccessor",
    "dataKey",
    "clockWise",
    "id",
    "textBreakAll",
    "zIndex",
    "fill",
    "style",
    "background",
  );

  const valueOf = (
    entry: CartesianLabelListEntry | PolarLabelListEntry,
    index: number,
  ): RenderableText => {
    if (!isNullish(props.dataKey)) {
      const v = getValueByDataKey(entry.payload, props.dataKey);
      return isRenderableText(v) ? v : undefined;
    }
    return (props.valueAccessor ?? defaultAccessor)(entry, index);
  };

  /*
   * The explicit fill from LabelList props wins, then the fill from the label theme.
   * Without a theme, the label falls back to the fill of the entry.
   * With a theme, the fallback depends on the position, so that a label on top of a shape stays readable.
   */
  const themedPropsOf = (
    entry: CartesianLabelListEntry | PolarLabelListEntry,
    position: number,
  ) => {
    const labelTheme = resolveLabelTheme?.(position);
    const background = resolveLabelBackground(props.background, labelTheme?.background);
    const fallbackFill =
      theme() == null || dataLabelColors == null
        ? entry.fill
        : getAutomaticDataLabelFill({
            position: props.position,
            isPolar: isPolarViewBox(entry.viewBox),
            hasFilledShapes: dataLabelColors.hasFilledShapes,
            shapeColors: dataLabelColors.getShapeColors?.(position) ?? { fill: entry.fill },
            pageBackground: pageBackground(),
            hasOwnBackground: Boolean(background) || Boolean(props.halo),
          });
    return applyLabelTheme(labelTheme, props, fallbackFill);
  };

  /*
   * The labels in one pass, as recharts' LabelList renders them (LabelList.tsx:340-410): the entries that
   * are not clipped away, with the props of their Label, and the Text each one draws, keeping only the
   * texts that draw something. Each row then draws one element, so the list is a list of elements.
   * A label equal to the one with the same key before is kept, so the labels that did not change are not updated.
   */
  const rows = createMemo<ReadonlyArray<LabelRow>>((previous) => {
    const list = entries();
    if (list == null) {
      return [];
    }
    const clip = clipArea?.();
    const hasContent = typeof props.content === "function";
    const next: LabelRow[] = [];
    list.forEach((entry, position) => {
      if (isClippedAway(entry, clip)) {
        return;
      }
      const index = entry.originalDataIndex ?? position;
      const themedProps = themedPropsOf(entry, position);
      const label: LabelProps = {
        ...svgPropertiesAndEventsKeepCase({ ...entry }),
        ...others,
        id: isNullish(props.id) ? undefined : `${props.id}-${index}`,
        fill: themedProps.fill,
        style: themedProps.style,
        background: themedProps.background,
        parentViewBox: entry.parentViewBox,
        value: valueOf(entry, index),
        textBreakAll: props.textBreakAll,
        viewBox: entry.viewBox,
        index,
        /*
         * Here we don't want to use the default Label zIndex,
         * we want it to inherit the zIndex of the LabelList itself
         * which means just rendering as a regular child, without portaling anywhere.
         */
        zIndex: 0,
      };
      if (hasContent) {
        next.push({ key: `label-${index}`, label, text: undefined });
        return;
      }
      const box = isPolarViewBox(entry.viewBox)
        ? entry.viewBox
        : cartesianViewBoxToTrapezoid(entry.viewBox);
      const resolved = resolveDefaultProps(label, defaultLabelProps);
      const text =
        textOf == null ? getLabelText(resolved, box) : textOf(getLabelContentProps(resolved, box));
      if (text == null || !isTextDrawn({ ...text.attributes, ...text.text })) {
        return;
      }
      const hasBackground = text.text.background != null && text.text.background !== false;
      next.push({ key: `label-${index}${hasBackground ? "-background" : ""}`, label, text });
    });
    return reuseEqualItems(previous, next, labelRowsEqual);
  });

  return (
    <Show when={entries()}>
      <Show when={props.background}>
        <ZIndexLayer zIndex={getLabelBackgroundZIndex(labelZIndex(), props.background)} />
      </Show>
      <ZIndexLayer zIndex={labelZIndex()}>
        <DataLabelContextProvider value={true}>
          <LabelZIndexProvider value={labelZIndex}>
            <Layer class="recharts-label-list">
              <Show
                when={typeof props.content === "function"}
                fallback={
                  <For each={rows()} keyed={(row) => row.key}>
                    {(row) => <DrawnText {...row().text?.attributes} {...row().text?.text} />}
                  </For>
                }
              >
                <For each={rows()} keyed={(row) => row.key}>
                  {(row) => <Label {...row().label} />}
                </For>
              </Show>
            </Layer>
          </LabelZIndexProvider>
        </DataLabelContextProvider>
      </ZIndexLayer>
    </Show>
  );
}

LabelList.displayName = "LabelList";

function isLabelListProps(label: ImplicitLabelListType): label is Props {
  return (
    typeof label === "object" && label !== null && !Array.isArray(label) && !("nodeType" in label)
  );
}

/**
 * Renders a LabelList from the implicit `label` prop of a graphical item.
 */
export function LabelListFromLabelProp(props: {
  label?: ImplicitLabelListType;
  /**
   * The `pointer-events` of the rendered labels.
   *
   * Charts where a label can end up on top of a shape that has its own pointer events - such as the
   * Sankey, where a node label sits on the node rectangle - use this to keep the labels from
   * intercepting the events of the shape underneath them.
   */
  pointerEvents?: string;
}): JSX.Element {
  // Resolve the implicit `label` prop to the LabelList props it implies (DATA, not
  // JSX): `true` → no extra props; a render function → `content`; a props object →
  // itself. Anything else → undefined (render nothing). The <Show> below renders it.
  const labelListProps = createMemo<Props | undefined>(() => {
    const label = props.label;
    if (!label) {
      return undefined;
    }
    if (label === true) {
      return {};
    }
    if (isLabelContentAFunction(label)) {
      return { content: label };
    }
    return isLabelListProps(label) ? label : undefined;
  });

  return (
    <Show when={labelListProps()}>
      {(p) => <LabelList {...p()} pointerEvents={p().pointerEvents ?? props.pointerEvents} />}
    </Show>
  );
}
