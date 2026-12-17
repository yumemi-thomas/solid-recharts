// Ported from recharts 3.11.3 src/polar/Pie.tsx.
//
// Solid deviations:
//  - Registration goes through `registerInStore` (matched by id) instead of effect-dispatch components.
//  - Element-form shape / activeShape / inactiveShape / label / labelLine are N/A: Solid has no cloneElement.
//    The function, object and boolean forms are supported.
//  - The root Layer always renders, but the zIndex portal mounts only when there are sectors.
//  - The animation starts from the sectors of the selector, not from the themed ones, so a theme change
//    repaints the sectors in place.
//  - Without data, the <Cell> rows become the data. Solid finds them only by creating the children.
import { shallowEqual } from "../util/ShallowEqual";
import { type Accessor, createMemo, createSignal, For, merge, omit, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import {
  useActiveTooltipDataKeySelector,
  useActiveTooltipGraphicalItemIdSelector,
  useActiveTooltipIndexSelector,
} from "../state/sharedSelectors";
import { createSelection } from "../util/createSelection";
import { useUniqueId } from "../util/useUniqueId";
import {
  AnimatedItems,
  type AnimatedItemsFrame,
  type AnimationInterpolateFn,
  useAnimationCallbacks,
} from "../animation/AnimatedItems";
import { matchAppend, type AnimationMatchByProp } from "../animation/matchBy";
import type { MutableRef } from "../animation/useAnimationStartSnapshot";
import { usePolarChartLayout } from "../context/chartLayoutContext";
import type { EasingInput } from "../animation/easing";
import type { AnimationDuration, PolarLayout } from "../util/types";
import { Layer } from "../container/Layer";
import { Sector } from "../shape/Sector";
import { Curve } from "../shape/Curve";
import { isRenderableText, Text, type TextBackgroundProps } from "../component/Text";
import {
  type LabelListPropsWithPosition,
  LabelListFromLabelProp,
  PolarLabelListContextProvider,
  type PolarLabelListEntry,
} from "../component/LabelList";
import type { LegendPayload } from "../component/DefaultLegendContent";
import type { RechartsFill } from "../fill/RechartsFill";
import {
  FillObjectDefinition,
  getEntryFillId,
  getFillUrl,
  getIndexedEntryFillObject,
  readEntryFill,
  splitFill,
  useThemeFillObjects,
} from "../fill/fillDefinitions";
import { getActiveStyleOverrides } from "../theme/activeStyles";
import { getOwnStyles, hasOwnColors, withoutColors } from "../theme/dataEntryStyles";
import {
  applyLabelTheme,
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  filledShapeLabelColors,
  useDataLabelThemeResolver,
  useIndexedLabelThemeResolver,
} from "../theme/labelTheme";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import {
  type ColorGraphicalItemStyle,
  type ColorStyles2D,
  getColorGraphicalItems,
} from "../theme/themeFill";
import {
  type CamelSvgProps,
  isDataAttribute,
  isSvgElementPropKey,
  svgPropertiesNoEventsFromUnknownKeepCase,
  svgPropertiesNoEventsKeepCase,
} from "../util/svgPropertiesNoEvents";
import { resolvePartialDefaultProps } from "../util/resolveDefaultProps";
import { Shape } from "../util/ActiveShapeUtils";
import type { ActiveShape, ShapeAnimationProps } from "../util/types";
import { CellReader, cellListsAreEqual, type CellProps } from "../component/Cell";
import { selectPieSectors, selectPieLegend } from "../state/selectors/pieSelectors";
import {} from "../state/selectors/tooltipSelectors";
import {
  DATA_ITEM_INDEX_ATTRIBUTE_NAME,
  DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME,
} from "../util/Constants";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import type { Formatter } from "../component/DefaultTooltipContent";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import {
  createMouseBoundary,
  createMouseBoundaryGroup,
  withMouseBoundary,
} from "../util/mouseBoundary";
import { SetPolarLegendPayload } from "../state/SetLegendPayload";
import { TooltipPayloadConfiguration } from "../state/tooltipSlice";
import {
  useMouseClickItemDispatch,
  useMouseEnterItemDispatch,
  useMouseLeaveItemDispatch,
} from "../context/tooltipContext";
import { getTooltipNameProp } from "../util/ChartUtils";
import { PieSettings } from "../state/types/PieSettings";
import { ChartData } from "../state/chartDataSlice";
import { GraphicalItemId } from "../state/graphicalItemsSlice";
import { TooltipPayload } from "../state/tooltipSlice";
import { ChartOffsetInternal, Coordinate, DataKey, LegendType, TooltipType } from "../util/types";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import { getMaxRadius, polarToCartesian } from "../util/PolarUtils";
import { getPercentValue, interpolate, isNumber, isNumOrStr, mathSign } from "../util/DataUtils";
import { getValueByDataKey } from "../util/ChartUtils";
import { registerInStore } from "../state/registerInStore";
import { trackData } from "../state/opaque";
import { PolarLabelContextProvider } from "../component/Label";

export type PieCoordinate = {
  cx: number;
  cy: number;
  innerRadius: number;
  outerRadius: number;
  maxRadius: number;
};

/**
 * One computed pie slice: the presentation props of the Pie, the fields of the data row and its <Cell>,
 * and the sector geometry.
 */
export interface PieSectorDataItem extends PieCoordinate, ColorStyles2D {
  startAngle: number;
  endAngle: number;
  midAngle: number;
  middleRadius: number;
  cornerRadius: number | undefined;
  paddingAngle: number;
  percent: number;
  name: string | number;
  value: number;
  dataKey: DataKey<unknown> | undefined;
  payload: unknown;
  style?: JSX.CSSProperties;
  /** Per-slice class from a matching <Cell> (if any). */
  class?: string;
  tooltipPayload: TooltipPayload;
  tooltipPosition: Coordinate;
}

/** Extra props recharts passes to the shape render-prop / active+inactive shapes. */
export type PieSectorShapeProps = PieSectorDataItem &
  ShapeAnimationProps & {
    index: number;
    isActive: boolean;
    tabIndex: number;
    "data-recharts-item-index": number;
    "data-recharts-item-id": string;
  };

/** The type of the Pie `shape` / `activeShape` / `inactiveShape` props (recharts parity name). */
export type PieShape = ActiveShape<PieSectorShapeProps, SVGPathElement>;

/** Props a Pie label render-function / element receives (sector + computed text anchor + endpoint). */
export type PieLabelRenderProps = PieSectorDataItem & {
  index: number;
  textAnchor: string;
  x: number;
  y: number;
  /**
   * Draws a background behind each label, same as the `background` prop of {@link Label}.
   */
  background?: boolean | TextBackgroundProps;
  /** Distance of the label from the sector. @defaultValue 20 */
  offsetRadius?: number;
};

/**
 * The `label` prop in Pie accepts a variety of alternatives:
 * - `true` renders the default labels;
 * - an object with a `position` becomes the props of a <LabelList>;
 * - an object without a `position` styles the default labels outside of the sectors, which support a `labelLine`;
 * - a function is called once for each label.
 */
export type PieLabel =
  | boolean
  | LabelListPropsWithPosition
  | Partial<PieLabelRenderProps>
  | ((props: PieLabelRenderProps) => JSX.Element | string | number);

export type PieLabelLine =
  | boolean
  | Record<string, unknown>
  | ((props: { points?: ReadonlyArray<Coordinate>; [k: string]: unknown }) => JSX.Element);

/** Spread an unknown data entry into a plain record (`{}` for non-objects). */
const toRecord = (entry: unknown): Record<string, unknown> =>
  typeof entry === "object" && entry != null ? { ...entry } : {};

const getOuterRadius = (
  dataPoint: unknown,
  outerRadius: number | string | ((element: unknown) => number | string),
  maxPieRadius: number,
): number => {
  if (typeof outerRadius === "function") {
    return getPercentValue(outerRadius(dataPoint), maxPieRadius, maxPieRadius * 0.8);
  }
  return getPercentValue(outerRadius, maxPieRadius, maxPieRadius * 0.8);
};

const parseCoordinateOfPie = (
  pieSettings: PieSettings,
  offset: ChartOffsetInternal,
  dataPoint: unknown,
): PieCoordinate => {
  const { top, left, width, height } = offset;
  const maxPieRadius = pieSettings.maxRadius ?? getMaxRadius(width, height);
  const cx = left + getPercentValue(pieSettings.cx, width, width / 2);
  const cy = top + getPercentValue(pieSettings.cy, height, height / 2);
  const innerRadius = getPercentValue(pieSettings.innerRadius, maxPieRadius, 0);
  const outerRadius = getOuterRadius(dataPoint, pieSettings.outerRadius, maxPieRadius);
  const maxRadius = pieSettings.maxRadius ?? Math.sqrt(width * width + height * height) / 2;

  return { cx, cy, innerRadius, outerRadius, maxRadius };
};

const parseDeltaAngle = (startAngle: number, endAngle: number): number => {
  const sign = mathSign(endAngle - startAngle);
  const deltaAngle = Math.min(Math.abs(endAngle - startAngle), 360);

  return sign * deltaAngle;
};

/** A missing value takes no space and no padding, same as zero. */
function isNonZeroNumber(value: unknown): value is number {
  return isNumber(value) && value !== 0;
}

export function computePieSectors({
  pieSettings,
  displayedData,
  cells,
  offset,
}: {
  pieSettings: PieSettings;
  displayedData: ChartData;
  /** Per-slice <Cell> presentation props, indexed by data position. */
  cells?: ReadonlyArray<CellProps> | undefined;
  offset: ChartOffsetInternal;
}): ReadonlyArray<PieSectorDataItem> | undefined {
  const { cornerRadius, startAngle, endAngle, dataKey, nameKey, tooltipType } = pieSettings;
  const minAngle = Math.abs(pieSettings.minAngle);
  const deltaAngle = parseDeltaAngle(startAngle, endAngle);
  const absDeltaAngle = Math.abs(deltaAngle);
  const notZeroItemCount = displayedData.filter((entry) =>
    isNonZeroNumber(getValueByDataKey(entry, dataKey, 0)),
  ).length;
  const paddingAngle = notZeroItemCount <= 1 ? 0 : (pieSettings.paddingAngle ?? 0);

  const firstNonZeroIndex = displayedData.findIndex((entry) =>
    isNonZeroNumber(getValueByDataKey(entry, dataKey, 0)),
  );
  const totalPaddingAngle =
    (absDeltaAngle >= 360 ? notZeroItemCount : notZeroItemCount - 1) * paddingAngle;

  const sum = displayedData.reduce<number>((result, entry) => {
    const val: unknown = getValueByDataKey(entry, dataKey, 0);
    return result + (isNumber(val) ? val : 0);
  }, 0);

  // Only apply minAngle redistribution when at least one non-zero segment's
  // natural angle falls below the minAngle threshold.
  const needsMinAngleAdjustment =
    minAngle > 0 &&
    sum > 0 &&
    displayedData.some((entry) => {
      const val: unknown = getValueByDataKey(entry, dataKey, 0);
      const percent = (isNumber(val) ? val : 0) / sum;
      return isNonZeroNumber(val) && percent * absDeltaAngle < minAngle;
    });
  const effectiveMinAngle = needsMinAngleAdjustment ? minAngle : 0;

  const realTotalAngle = absDeltaAngle - notZeroItemCount * effectiveMinAngle - totalPaddingAngle;

  if (sum <= 0) {
    return undefined;
  }

  let prev: PieSectorDataItem | undefined;
  return displayedData.map((entry: unknown, i: number): PieSectorDataItem => {
    const valRaw: unknown = getValueByDataKey(entry, dataKey, 0);
    const val: number = isNumber(valRaw) ? valRaw : 0;
    const nameRaw: unknown = getValueByDataKey(entry, nameKey, i);
    const name: string | number = isNumOrStr(nameRaw) ? nameRaw : i;
    const coordinate = parseCoordinateOfPie(pieSettings, offset, entry);
    const percent = val / sum;

    // <Cell> props win over the raw data row (recharts merges cells[i].props
    // onto the entry); both can supply fill/stroke/class.
    const entryWithCellInfo = { ...toRecord(entry), ...toRecord(cells?.[i]) };
    // `id` from a data entry is never spread on rendered elements to avoid duplicate DOM ids.
    // The raw entry, id included, stays available through `payload`.
    const entryWithoutId = { ...entryWithCellInfo };
    delete entryWithoutId.id;
    const entryFill = readEntryFill(entryWithCellInfo);
    const sectorColor = entryFill.color ?? pieSettings.fill;

    // Leading zero values take no space, so the first visible sector gets no padding in front of it.
    const isFirstAfterLeadingZeros = i > 0 && i === firstNonZeroIndex;
    const hasPadding = isNonZeroNumber(valRaw) && !isFirstAfterLeadingZeros;

    let tempStartAngle: number;
    if (i) {
      // prev is defined for i > 0.
      tempStartAngle =
        (prev?.endAngle ?? startAngle) + mathSign(deltaAngle) * paddingAngle * (hasPadding ? 1 : 0);
    } else {
      tempStartAngle = startAngle;
    }

    const tempEndAngle =
      tempStartAngle +
      mathSign(deltaAngle) *
        ((isNonZeroNumber(valRaw) ? effectiveMinAngle : 0) + percent * realTotalAngle);
    const midAngle = (tempStartAngle + tempEndAngle) / 2;
    const middleRadius = (coordinate.innerRadius + coordinate.outerRadius) / 2;

    const tooltipPayload: TooltipPayload = [
      {
        name,
        value: val,
        payload: entryWithCellInfo,
        dataKey,
        type: tooltipType,
        color: sectorColor,
        fill: sectorColor,
        graphicalItemId: pieSettings.id,
      },
    ];
    const tooltipPosition = polarToCartesian(coordinate.cx, coordinate.cy, middleRadius, midAngle);

    const sector: PieSectorDataItem = {
      ...pieSettings.presentationProps,
      percent,
      cornerRadius: typeof cornerRadius === "string" ? parseFloat(cornerRadius) : cornerRadius,
      name,
      tooltipPayload,
      midAngle,
      middleRadius,
      tooltipPosition,
      ...entryWithoutId,
      // a fill object from the data paints the sector later; the sector itself keeps its base color
      ...(entryFill.fillObject == null ? undefined : { fill: sectorColor }),
      ...coordinate,
      value: val,
      dataKey,
      startAngle: tempStartAngle,
      endAngle: tempEndAngle,
      payload: entryWithCellInfo,
      paddingAngle: hasPadding ? mathSign(deltaAngle) * paddingAngle : 0,
    };
    prev = sector;
    return sector;
  });
}

// Default per-frame interpolation for Pie sectors (the `animationInterpolateFn`
// the new AnimatedItems engine drives). Mirrors recharts 3.9 `defaultPieAnimateItems`:
// it walks the matched/added items in order, accumulating `curAngle` from the first
// non-removed sector's `next.startAngle`, and interpolates each sector's angular
// SWEEP (matched: prev-sweep→next-sweep; added: 0→next-sweep) per frame. Removed
// sectors are dropped. `interpolate` rounds the delta to 4 decimals, so the settled
// (t=1) frame is byte-identical to the reference (e.g. the closing sector lands at
// 255.0003, not 255). Pie is POLAR, so the LayoutType is PolarLayout (unused here,
// matching the reference — angle accumulation is layout-independent).
export const defaultPieAnimateItems: AnimationInterpolateFn<PieSectorDataItem, PolarLayout> = (
  items,
  animationElapsedTime,
) => {
  if (items == null) return [];
  const stepData: PieSectorDataItem[] = [];
  // The arrow predicate is an inferred type guard (TS 5.5+), so `firstNonRemoved`
  // is already narrowed to a non-`removed` item — both `added` and `matched` carry `next`.
  const firstNonRemoved = items.find((item) => item.status !== "removed");
  let curAngle: number = firstNonRemoved != null ? firstNonRemoved.next.startAngle : 0;

  items.forEach((item, index) => {
    if (item.status === "removed") return;

    if (item.status === "matched") {
      // The padding itself can change (a value that crosses zero loses it), so it follows the arc angle.
      const paddingAngle =
        index > 0
          ? interpolate(
              item.prev.paddingAngle ?? 0,
              item.next.paddingAngle ?? 0,
              animationElapsedTime,
            )
          : 0;
      const angle = interpolate(
        item.prev.endAngle - item.prev.startAngle,
        item.next.endAngle - item.next.startAngle,
        animationElapsedTime,
      );
      const latest = {
        ...item.next,
        startAngle: curAngle + paddingAngle,
        endAngle: curAngle + angle + paddingAngle,
      };
      stepData.push(latest);
      curAngle = latest.endAngle;
    } else {
      // added
      const paddingAngle = index > 0 ? (item.next.paddingAngle ?? 0) : 0;
      const deltaAngle = interpolate(
        0,
        item.next.endAngle - item.next.startAngle,
        animationElapsedTime,
      );
      const latest = {
        ...item.next,
        startAngle: curAngle + paddingAngle,
        endAngle: curAngle + deltaAngle + paddingAngle,
      };
      stepData.push(latest);
      curAngle = latest.endAngle;
    }
  });
  return stepData;
};

// SVG presentation props that the Pie passes to every sector, minus the ones it redeclares below.
type PieSvgAttributes = Omit<
  CamelSvgProps<JSX.SVGAttributes<SVGElement>>,
  | `on${string}`
  | "children"
  | "class"
  | "fill"
  | "id"
  | "stroke"
  | "strokeWidth"
  | "style"
  | "ref"
  | keyof ColorStyles2D
>;

/** Pie passes these to the tooltip handlers, so `adaptEventsOfChild` must leave them out. */
const itemDispatchEvents: ReadonlyArray<string> = ["onMouseEnter", "onMouseLeave", "onClick"];

export interface PieProps<DataPointType = Record<string, unknown>, DataValueType = unknown>
  extends PieSvgAttributes, Omit<ColorStyles2D, "fill">, ItemEventHandlers<PieSectorDataItem> {
  cx?: number | string;
  cy?: number | string;
  startAngle?: number;
  endAngle?: number;
  paddingAngle?: number;
  innerRadius?: number | string;
  outerRadius?: number | string | ((element: unknown) => number | string);
  cornerRadius?: number | string;
  data?: ChartData;
  dataKey?: DataKey<DataPointType, DataValueType>;
  nameKey?: DataKey<DataPointType>;
  name?: string | number;
  /**
   * The fill of the sectors. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. A `fill` in the data, or on a `Cell`, wins over it.
   *
   * @since 3.11 accepts a fill object
   * @defaultValue #808080, or the color of each sector from the theme
   */
  fill?: string | RechartsFill;
  style?: JSX.CSSProperties;
  legendType?: LegendType;
  tooltipType?: TooltipType;
  /** Formats this Pie's tooltip value; takes precedence over the Tooltip-level `formatter`. */
  formatter?: Formatter;
  minAngle?: number;
  maxRadius?: number;
  hide?: boolean;
  /**
   * Custom sector shape (function form): called per slice with its computed
   * geometry + payload, its return replaces the default <Sector>.
   * The element form is N/A, see header.
   */
  shape?: ActiveShape<PieSectorShapeProps, SVGPathElement>;
  /**
   * The shape rendered for the ACTIVE sector (hover/touch/keyboard). Object form
   * merges its fields onto the sector; function form is called with the sector
   * props; boolean true uses the default Sector with the `recharts-active-shape`
   * class. (Element form is N/A by design — Solid has no cloneElement.)
   */
  activeShape?: ActiveShape<PieSectorShapeProps, SVGPathElement>;
  /** The shape rendered for INACTIVE sectors when there is an active sector. */
  inactiveShape?: ActiveShape<PieSectorShapeProps, SVGPathElement>;
  /** Renders one label per sector (see {@link PieLabel}). */
  label?: PieLabel;
  /** Draws a connector line from each sector to its label (see {@link PieLabelLine}). */
  labelLine?: PieLabelLine;
  rootTabIndex?: number;
  onAnimationStart?: () => void;
  onAnimationEnd?: () => void;
  /** Per-sector pointer/touch handlers, called `(sector, index, event)`. */
  onClick?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseDown?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseUp?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseMove?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseOver?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseOut?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseEnter?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onMouseLeave?: (data: PieSectorDataItem, index: number, event: MouseEvent) => void;
  onTouchStart?: (data: PieSectorDataItem, index: number, event: TouchEvent) => void;
  onTouchMove?: (data: PieSectorDataItem, index: number, event: TouchEvent) => void;
  onTouchEnd?: (data: PieSectorDataItem, index: number, event: TouchEvent) => void;
  isAnimationActive?: boolean | "auto";
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  /** Custom per-frame interpolation for the pie sectors (v3.9). */
  animationInterpolateFn?: AnimationInterpolateFn<PieSectorDataItem, PolarLayout>;
  /** How prev/next sectors are matched across data updates (v3.9). @defaultValue matchAppend */
  animationMatchBy?: AnimationMatchByProp<PieSectorDataItem>;
  /**
   * Z-Index of this component and its children; the higher, the more on top.
   * @defaultValue 100 (DefaultZIndexes.area)
   */
  zIndex?: number;
  id?: string;
  class?: string;
  angleAxisId?: GraphicalItemId | number;
  radiusAxisId?: GraphicalItemId | number;
  /** <Cell> children supplying per-slice fill/stroke/class overrides. */
  children?: JSX.Element;
}

const getTextAnchor = (x: number, cx: number): string => {
  if (x > cx) {
    return "start";
  }
  if (x < cx) {
    return "end";
  }
  return "middle";
};

/** Class string from a label/labelLine object option (`{ className }` or `{ class }`). */
const getClassFromOption = (option: unknown): string | undefined => {
  if (typeof option === "object" && option != null) {
    const rec: Record<string, unknown> = { ...option };
    if (typeof rec.className === "string") {
      return rec.className;
    }
    if (typeof rec.class === "string") {
      return rec.class;
    }
  }
  return undefined;
};

const isTextAnchor = (v: string): v is "start" | "middle" | "end" | "inherit" =>
  v === "start" || v === "middle" || v === "end" || v === "inherit";

/**
 * Properties needed by custom label renderers that happen to share their names with SVG
 * attributes. Everything else that is a valid SVG property must not leak from a data entry
 * onto the label line or the label text: labels keep the entry color only.
 * https://github.com/recharts/recharts/issues/7974
 */
const LABEL_GEOMETRY_PROP_KEYS: ReadonlySet<string> = new Set(["cx", "cy", "r", "name"]);

function filterEntryPropsForLabels(entry: PieSectorDataItem): PieSectorDataItem {
  const result = { ...entry };
  for (const key of Object.keys(result)) {
    const isStyle = key === "class" || isSvgElementPropKey(key) || isDataAttribute(key);
    if (isStyle && !LABEL_GEOMETRY_PROP_KEYS.has(key)) {
      Reflect.deleteProperty(result, key);
    }
  }
  return result;
}

function isLabelListLabel(label: PieLabel | undefined): label is LabelListPropsWithPosition {
  return typeof label === "object" && label != null && "position" in label;
}

/**
 * Returns the props of the default Pie label, if the `label` prop sets them as an object.
 */
function getPieLabelObject(label: PieLabel | undefined): Partial<PieLabelRenderProps> | undefined {
  return typeof label === "object" && label != null && !isLabelListLabel(label) ? label : undefined;
}

type PieLabelLineProps = {
  points: ReadonlyArray<Coordinate>;
  fill: string;
  stroke: string | undefined;
  index: number;
};

function renderLabelLineItem(option: PieLabelLine, lineProps: PieLabelLineProps): JSX.Element {
  if (typeof option === "function") {
    return option(lineProps);
  }
  const cls = ["recharts-pie-label-line", getClassFromOption(option)].filter(Boolean).join(" ");
  return <Curve {...lineProps} type="linear" class={cls} />;
}

function renderLabelItem(
  option: PieLabel,
  labelProps: PieLabelRenderProps,
  value: unknown,
): JSX.Element {
  let label: unknown = value;
  if (typeof option === "function") {
    const rendered = option(labelProps);
    if (!isRenderableText(rendered)) {
      return rendered;
    }
    label = rendered;
  }
  const cls = ["recharts-pie-label-text", getClassFromOption(option)].filter(Boolean).join(" ");
  return (
    <Text
      {...labelProps}
      alignmentBaseline="middle"
      textAnchor={isTextAnchor(labelProps.textAnchor) ? labelProps.textAnchor : undefined}
      class={cls}
    >
      {isRenderableText(label) ? label : undefined}
    </Text>
  );
}

function PieLabelItem(props: {
  entry: PieSectorDataItem;
  index: number;
  presentationProps: Record<string, unknown>;
  label: PieLabel;
  labelLine: PieLabelLine;
  dataKey: DataKey<unknown> | undefined;
}): JSX.Element {
  const resolveLabelTheme = useDataLabelThemeResolver();
  const labelObject = (): Partial<PieLabelRenderProps> | undefined =>
    getPieLabelObject(props.label);
  const midAngle = (): number => (props.entry.startAngle + props.entry.endAngle) / 2;
  const endPoint = (): Coordinate =>
    polarToCartesian(
      props.entry.cx,
      props.entry.cy,
      props.entry.outerRadius + (labelObject()?.offsetRadius || 20),
      midAngle(),
    );

  const labelProps = createMemo<PieLabelRenderProps>(() => {
    const end = endPoint();
    const ownProps: PieLabelRenderProps = {
      ...props.presentationProps,
      ...filterEntryPropsForLabels(props.entry),
      fill: props.entry.fill,
      stroke: "none",
      ...svgPropertiesNoEventsFromUnknownKeepCase(props.label),
      index: props.index,
      textAnchor: getTextAnchor(end.x, props.entry.cx),
      x: end.x,
      y: end.y,
    };
    const themedLabelProps = applyLabelTheme(
      resolveLabelTheme?.(props.index),
      {
        fill: labelObject()?.fill,
        style: labelObject()?.style ?? ownProps.style,
        background: labelObject()?.background,
      },
      ownProps.fill,
    );
    return { ...ownProps, ...themedLabelProps };
  });

  const lineProps = createMemo<PieLabelLineProps>(() => ({
    ...props.presentationProps,
    ...filterEntryPropsForLabels(props.entry),
    fill: "none",
    stroke: props.entry.fill,
    ...svgPropertiesNoEventsFromUnknownKeepCase(props.labelLine),
    index: props.index,
    points: [
      polarToCartesian(props.entry.cx, props.entry.cy, props.entry.outerRadius, midAngle()),
      endPoint(),
    ],
  }));

  return (
    <Layer>
      {props.labelLine ? renderLabelLineItem(props.labelLine, lineProps()) : null}
      {renderLabelItem(
        props.label,
        labelProps(),
        getValueByDataKey(props.entry.payload, props.dataKey, props.entry.value),
      )}
    </Layer>
  );
}

/** A sector label, keyed as recharts keys it: by the angles of the sector and its index. */
type PieLabelRow = { key: string; entry: PieSectorDataItem; index: number };

function PieLabels(props: {
  sectors: ReadonlyArray<PieSectorDataItem>;
  presentationProps: Record<string, unknown>;
  label: PieLabel;
  labelLine: PieLabelLine;
  dataKey: DataKey<unknown> | undefined;
}): JSX.Element {
  const rows = createMemo<ReadonlyArray<PieLabelRow>>(() =>
    props.sectors.map((entry, index) => ({
      key: `label-${entry.startAngle}-${entry.endAngle}-${entry.midAngle}-${index}`,
      entry,
      index,
    })),
  );
  /*
   * recharts renders each label in its own ZIndexLayer, in the label layer (Pie.tsx:912-926). The labels
   * of the Pie share one ZIndexLayer here, which puts them in the label layer in the same order, and each
   * label is its `<g>`. A label whose sector changes angles mounts anew, as its key changes in recharts.
   */
  return (
    <Layer class="recharts-pie-labels">
      <ZIndexLayer zIndex={DefaultZIndexes.label}>
        <For each={rows()} keyed={(row) => row.key}>
          {(row) => (
            <PieLabelItem
              entry={row().entry}
              index={row().index}
              presentationProps={props.presentationProps}
              label={props.label}
              labelLine={props.labelLine}
              dataKey={props.dataKey}
            />
          )}
        </For>
      </ZIndexLayer>
    </Layer>
  );
}

const NO_GRAPHICAL_ITEMS: ReadonlyArray<ColorGraphicalItemStyle> = [];

/**
 * Resolves the styles of a single sector when a theme is present.
 * Returns undefined without a theme, in which case the legacy styles apply.
 *
 * The legacy default fill and stroke of the Pie are never part of the result,
 * because they never apply together with a theme.
 *
 * @param payload the data entry, merged with the props of its Cell
 * @param index index of the sector
 * @param graphicalItems graphical item styles from the theme
 * @param explicitStyleProps style props that the user set on the Pie, before applying defaults
 */
function getThemedPieStyles(
  payload: unknown,
  index: number,
  graphicalItems: ReadonlyArray<ColorGraphicalItemStyle>,
  explicitStyleProps: ColorStyles2D,
): ColorStyles2D | undefined {
  const graphicalItemStyle = graphicalItems[index % graphicalItems.length];
  if (graphicalItemStyle == null) {
    return undefined;
  }
  // A fill object in the data entry counts by its color only, so one without a color keeps the theme colors
  const entryStyles: ColorStyles2D = { ...toRecord(payload), fill: readEntryFill(payload).color };

  // The data entry wins over the Pie props, and both win over the theme.
  const ownStyles = { ...getOwnStyles(explicitStyleProps), ...getOwnStyles(entryStyles) };
  /*
   * If the data entry (or its Cell), or the Pie itself, brings its own colors,
   * the sector drops the theme fill and stroke together, so that the colors never mix.
   * Styles without a color of their own merge with the theme field by field.
   */
  const hasExplicitColors = hasOwnColors(entryStyles) || hasOwnColors(explicitStyleProps);
  return {
    fill: hasExplicitColors ? ownStyles.fill : graphicalItemStyle.fill,
    fillOpacity: ownStyles.fillOpacity ?? graphicalItemStyle.fillOpacity,
    stroke: hasExplicitColors ? ownStyles.stroke : graphicalItemStyle.stroke,
    strokeOpacity: ownStyles.strokeOpacity ?? graphicalItemStyle.strokeOpacity,
    strokeWidth: ownStyles.strokeWidth ?? graphicalItemStyle.strokeWidth,
    strokeDasharray: ownStyles.strokeDasharray ?? graphicalItemStyle.strokeDasharray,
  };
}

/**
 * Legend and Tooltip show a single color for each sector.
 * Pie sectors are primarily filled, so the fill wins. A sector that has no fill shows its stroke instead.
 */
function getPieEntryColor(styles: ColorStyles2D): string | undefined {
  return styles.fill && styles.fill !== "none" ? styles.fill : styles.stroke;
}

function getThemedPieSector(
  sector: PieSectorDataItem,
  index: number,
  graphicalItems: ReadonlyArray<ColorGraphicalItemStyle>,
  explicitStyleProps: ColorStyles2D,
): PieSectorDataItem {
  const styles = getThemedPieStyles(sector.payload, index, graphicalItems, explicitStyleProps);
  if (styles == null) {
    return sector;
  }
  return {
    ...sector,
    ...styles,
    tooltipPayload: sector.tooltipPayload.map((item) => ({
      ...item,
      color: getPieEntryColor(styles),
      fill: styles.fill,
    })),
  };
}

/** What a sector draws, without its active state. */
type PieSectorRow = ShapeAnimationProps & {
  entry: PieSectorDataItem;
  index: number;
  fill: string | undefined;
};

/** An `activeShape` object can set a static fill, and the Tooltip shows it. */
function getActiveShapeFill(activeShape: PieShape | undefined): string | undefined {
  if (activeShape == null || typeof activeShape !== "object") {
    return undefined;
  }
  return typeof activeShape.fill === "string" ? activeShape.fill : undefined;
}

export const pieDefaultProps = {
  animationBegin: 400,
  animationDuration: 1500,
  animationEasing: "ease",
  animationInterpolateFn: defaultPieAnimateItems,
  animationMatchBy: matchAppend,
  isAnimationActive: "auto",
  cx: "50%",
  cy: "50%",
  dataKey: "value",
  endAngle: 360,
  fill: "#808080",
  hide: false,
  innerRadius: 0,
  label: false,
  labelLine: true,
  legendType: "rect",
  minAngle: 0,
  nameKey: "name",
  outerRadius: "80%",
  paddingAngle: 0,
  rootTabIndex: 0,
  startAngle: 0,
  stroke: "#fff",
  zIndex: DefaultZIndexes.area,
} as const satisfies Partial<PieProps>;

// The Pie's children, rendered under the polar label context of the first sector, with
// their <Cell>s collected while they are created (CellReader). Port of the children mount
// in recharts' SectorsWithAnimation (src/polar/Pie.tsx:1016-1026).
//
// A component, so it runs once and holds no tracking scope: the label context is fed from
// prop getters, which the provider reads reactively. A data or geometry update therefore
// moves the label viewBox without re-creating the children — what a reactive insert such as
// `{renderChildren()}` reading `sectors()` in its body would do on every update.
function PieChildren(props: {
  firstSector: PieSectorDataItem | undefined;
  startAngle: number;
  endAngle: number;
  onCells: (cells: Accessor<ReadonlyArray<CellProps>>) => void;
  children: JSX.Element;
}): JSX.Element {
  return (
    <PolarLabelContextProvider
      cx={props.firstSector?.cx ?? 0}
      cy={props.firstSector?.cy ?? 0}
      innerRadius={props.firstSector?.innerRadius ?? 0}
      outerRadius={props.firstSector?.outerRadius ?? 0}
      startAngle={props.startAngle}
      endAngle={props.endAngle}
      clockWise={false}
    >
      <CellReader onCells={props.onCells}>{props.children}</CellReader>
    </PolarLabelContextProvider>
  );
}

export function Pie<DataPointType = Record<string, unknown>, DataValueType = unknown>(
  props: PieProps<DataPointType, DataValueType>,
): JSX.Element {
  const store = useAppStore();
  // From here on, `fill` is the base color; the fill object is read from `props`.
  const fillColor = (): string | undefined => splitFill(props.fill).color;
  const pieFillObject = (): RechartsFill | undefined => splitFill(props.fill).fillObject;
  const explicitStyleProps: ColorStyles2D = {
    get fill() {
      return fillColor();
    },
    get fillOpacity() {
      return props.fillOpacity;
    },
    get stroke() {
      return props.stroke;
    },
    get strokeOpacity() {
      return props.strokeOpacity;
    },
    get strokeWidth() {
      return props.strokeWidth;
    },
    get strokeDasharray() {
      return props.strokeDasharray;
    },
  };
  // `merge` alone lets an explicit `undefined` win over a default.
  const resolved = resolvePartialDefaultProps<object>(props, pieDefaultProps);
  const merged = merge(pieDefaultProps, omit(props, "fill"), resolved, {
    get fill(): string {
      return fillColor() ?? pieDefaultProps.fill;
    },
  });
  const id = useUniqueId("recharts-pie", () => props.id);
  const propsWithoutId = omit(merged, "id", "children");
  const presentationProps = createMemo(() => svgPropertiesNoEventsKeepCase({ ...propsWithoutId }), {
    equals: shallowEqual,
  });
  // As in recharts, the sectors get the class of the Pie, unless their data entry or Cell has its own.
  const sectorPresentationProps = createMemo(
    () =>
      merged.class == null ? presentationProps() : { ...presentationProps(), class: merged.class },
    { equals: shallowEqual },
  );

  const theme = useRechartsTheme();
  const graphicalItems = (): ReadonlyArray<ColorGraphicalItemStyle> =>
    getColorGraphicalItems(theme()?.graphicalItems) ?? NO_GRAPHICAL_ITEMS;
  const themeFillObjects = useThemeFillObjects();
  // The legacy default fill and stroke never apply together with a theme, and that is true in the Tooltip too.
  const isThemed = (): boolean => graphicalItems().length > 0;
  const themedStyleProps = (): ColorStyles2D => (isThemed() ? explicitStyleProps : merged);
  // The theme active colors go with the theme colors, so a Pie with its own colors drops them in the active state too.
  const indexedActiveStyles = createMemo(() => {
    const hasExplicitColors = hasOwnColors(explicitStyleProps);
    return graphicalItems().map((style) =>
      hasExplicitColors ? withoutColors(style.active) : style.active,
    );
  });

  if (store != null) {
    registerInStore<PieSettings>(
      () => ({
        id,
        type: "pie",
        data: trackData(merged.data),
        dataKey: merged.dataKey,
        hide: merged.hide,
        angleAxisId: merged.angleAxisId ?? 0,
        radiusAxisId: merged.radiusAxisId ?? 0,
        name: merged.name,
        nameKey: merged.nameKey,
        tooltipType: merged.tooltipType,
        legendType: merged.legendType,
        fill: merged.fill,
        cx: merged.cx,
        cy: merged.cy,
        startAngle: merged.startAngle,
        endAngle: merged.endAngle,
        paddingAngle: merged.paddingAngle,
        minAngle: merged.minAngle,
        innerRadius: merged.innerRadius,
        outerRadius: merged.outerRadius,
        cornerRadius: merged.cornerRadius,
        maxRadius: merged.maxRadius,
        presentationProps: sectorPresentationProps(),
      }),
      {
        add: (next) => store.actions.graphicalItems.addPolarGraphicalItem(next),
        replace: (prev, next) =>
          store.actions.graphicalItems.replacePolarGraphicalItem({ prev, next }),
        remove: (prev) => store.actions.graphicalItems.removePolarGraphicalItem(prev),
      },
    );
  }

  // Per-slice <Cell> overrides are collected while the children render under the Pie's own polar
  // label context (CellReader), which hands over an accessor of their props. `ownedWrite` is narrowly
  // scoped to this internal child-registration channel. Until the children have been read once, the
  // cells are unknown: the sectors are not drawn before then (see `cellsCollected` below), as
  // recharts reads the cells before it computes the sectors (src/polar/Pie.tsx:627, 1119).
  const [cellsSource, setCellsSource] = createSignal<
    { cells: Accessor<ReadonlyArray<CellProps>> } | undefined
  >(undefined, { ownedWrite: true });
  // Without children there are no cells to wait for (`in` does not evaluate the children).
  const hasChildren = (): boolean => "children" in props;
  const cellsCollected = (): boolean => !hasChildren() || cellsSource() != null;
  const cells = createMemo(() => cellsSource()?.cells() ?? [], { equals: cellListsAreEqual });
  const updateCells = (next: Accessor<ReadonlyArray<CellProps>>): void => {
    if (hasChildren()) {
      setCellsSource({ cells: next });
    }
  };
  const sectors = useAppSelector((state) => selectPieSectors(state, id, cells()));
  const themedSectors = createMemo<ReadonlyArray<PieSectorDataItem>>(() =>
    (sectors() ?? []).map((sector, index) =>
      getThemedPieSector(sector, index, graphicalItems(), explicitStyleProps),
    ),
  );
  const sectorFillObjects = createMemo<ReadonlyArray<RechartsFill | undefined>>(
    () =>
      themedSectors().map((sector, index) =>
        getIndexedEntryFillObject(
          sector.payload,
          index,
          pieFillObject(),
          themeFillObjects(),
          hasOwnColors(explicitStyleProps),
        ),
      ),
    { equals: shallowEqual },
  );

  // Layer takes a single class string (user-class forwarding parity with clsx).
  const layerClass = (): string =>
    ["recharts-pie", merged.class].filter((c): c is string => Boolean(c)).join(" ");

  // Item-type tooltip: one payload per sector, positioned at the sector's middle.
  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => {
    const activeShapeFill = getActiveShapeFill(merged.activeShape);
    const styles = themedStyleProps();
    return {
      dataDefinedOnItem: themedSectors().map((sector) =>
        activeShapeFill == null
          ? sector.tooltipPayload
          : sector.tooltipPayload.map((item) => ({
              ...item,
              color: activeShapeFill,
              fill: activeShapeFill,
            })),
      ),
      getPosition: (index) => themedSectors()[Number(index)]?.tooltipPosition,
      settings: {
        stroke: styles.stroke,
        strokeWidth: styles.strokeWidth,
        fill: styles.fill,
        dataKey: merged.dataKey,
        nameKey: merged.nameKey,
        name: getTooltipNameProp(merged.name, merged.dataKey),
        hide: merged.hide,
        type: merged.tooltipType,
        color: styles.fill,
        unit: "",
        formatter: merged.formatter,
        graphicalItemId: id,
      },
    };
  });

  // Legend: one entry per displayed-data row (selectPieLegend) — independent of
  // the sectors, so it still renders when every value is zero (sum<=0 → no sectors).
  const legendEntries = useAppSelector((state) => selectPieLegend(state, id, cells()));
  const legendPayload = createMemo<ReadonlyArray<LegendPayload>>(() =>
    (legendEntries() ?? []).map((entry, index) => {
      const payloadWithCell = { ...entry.payload, ...toRecord(cells()[index]) };
      const fill = getIndexedEntryFillObject(
        payloadWithCell,
        index,
        pieFillObject(),
        themeFillObjects(),
        hasOwnColors(explicitStyleProps),
      );
      const styles = getThemedPieStyles(
        payloadWithCell,
        index,
        graphicalItems(),
        explicitStyleProps,
      );
      if (styles == null) {
        return fill == null ? entry : { ...entry, fill };
      }
      return { ...entry, color: getPieEntryColor(styles), fill };
    }),
  );

  // Active-sector tracking (hover/touch/keyboard) drives activeShape/inactiveShape.
  const activeIndex = useActiveTooltipIndexSelector();
  const selected = createSelection(activeIndex);
  const activeDataKey = useActiveTooltipDataKeySelector();
  const activeGraphicalItemId = useActiveTooltipGraphicalItemIdSelector();

  // Per-sector item-hover dispatch, chained with the user handlers (data, index, event).
  // Getter args: the hooks read handler/dataKey at event time (fresh, never stale).
  const onItemEnter = useMouseEnterItemDispatch<PieSectorDataItem>(
    () => props.onMouseEnter,
    () => merged.dataKey,
    id,
  );
  const onItemLeave = useMouseLeaveItemDispatch<PieSectorDataItem>(() => props.onMouseLeave);
  const itemBoundaries = createMouseBoundaryGroup();
  const onItemClick = useMouseClickItemDispatch<PieSectorDataItem>(
    () => props.onClick,
    () => merged.dataKey,
    id,
  );

  // Enter / re-animation: the sectors grow from their start angle, driven by the
  // new v3.9 engine via <AnimatedItems>. `previousSectorsRef` holds the latest
  // visible frame so a re-animation (data change) tweens from where the sectors
  // currently are; it is managed by AnimatedItems via useAnimationStartSnapshot.
  // Pie is POLAR — the AnimatedItems LayoutType is PolarLayout ("centric" for a
  // PieChart). At isAnimationActive=false the engine jumps to t=1 →
  // defaultPieAnimateItems(_, 1) === the byte-identical final frame.
  const previousSectorsRef: MutableRef<ReadonlyArray<PieSectorDataItem> | null | undefined> = {
    current: null,
  };
  const polarLayout = usePolarChartLayout();

  // Tracks animation in-progress (gates the labels). ownedWrite: handleAnimationEnd
  // can fire from the driver's effect-cleanup when a mid-animation chart is disposed
  // (route/soft navigation) — a legal teardown write.
  const { isAnimating, handleAnimationStart, handleAnimationEnd } = useAnimationCallbacks(
    () => props.onAnimationStart?.(),
    () => props.onAnimationEnd?.(),
  );

  const resolveLabelTheme = useIndexedLabelThemeResolver(graphicalItems);
  const labelListEntries = createMemo<ReadonlyArray<PolarLabelListEntry> | undefined>(
    () =>
      isAnimating()
        ? undefined
        : themedSectors().map((entry) => ({
            value: entry.value,
            payload: entry.payload,
            clockWise: false,
            parentViewBox: undefined,
            viewBox: {
              cx: entry.cx,
              cy: entry.cy,
              innerRadius: entry.innerRadius,
              outerRadius: entry.outerRadius,
              startAngle: entry.startAngle,
              endAngle: entry.endAngle,
              clockWise: false,
            },
            fill: entry.fill,
          })),
    { lazy: true },
  );

  const hasSelection = createMemo(() => Boolean(activeIndex()), { lazy: true });
  const isSectorActive = (index: number): boolean => {
    const ai = selected[index];
    return (
      ai === true &&
      (activeDataKey() == null || merged.dataKey === activeDataKey()) &&
      (activeGraphicalItemId() == null || activeGraphicalItemId() === id)
    );
  };

  // What recharts' `PieSectors` computes for each sector in its render (Pie.tsx:949-1058), in one memo per
  // frame: each sector reads only its own. A fully collapsed sector renders only if it is the only one, so
  // the first entrance frame is empty; filtered here, and not with a <Show> per sector.
  const createSectorRows = (
    frame: Accessor<AnimatedItemsFrame<PieSectorDataItem>>,
  ): Accessor<ReadonlyArray<PieSectorRow>> =>
    createMemo(() => {
      const { items, animationElapsedTime, isEntrance } = frame();
      const animating = isAnimating() || animationElapsedTime < 1;
      const fillObjects = sectorFillObjects();
      return items.flatMap((entry, index) =>
        entry.startAngle !== 0 || entry.endAngle !== 0 || items.length === 1
          ? [
              {
                entry,
                index,
                fill:
                  fillObjects[index] == null ? entry.fill : getFillUrl(getEntryFillId(id, index)),
                animationElapsedTime,
                isAnimating: animating,
                isEntrance,
              },
            ]
          : [],
      );
    });

  // Keyed by its index, so the index of a sector does not change.
  const PieSector = (sector: { row: PieSectorRow }): JSX.Element => {
    const index = untrack(() => sector.row.index);
    const entry = (): PieSectorDataItem => sector.row.entry;
    const isActive = createMemo(() => isSectorActive(index));
    /*
     * Same as `activeBar` in Bar: `activeShape={true}` renders the `shape`,
     * so a custom `shape` renders the active sector too, and it decides on its own how the active state looks like.
     */
    const activeOption = (): PieShape | undefined => {
      const activeShape = merged.activeShape;
      if (!isActive() || !activeShape) {
        return undefined;
      }
      return activeShape === true ? (merged.shape ?? true) : activeShape;
    };
    const inactiveOption = (): PieShape | undefined =>
      merged.inactiveShape != null && activeOption() == null && hasSelection()
        ? merged.inactiveShape
        : undefined;
    const option = createMemo(
      (): PieShape | undefined => activeOption() ?? inactiveOption() ?? merged.shape,
    );

    const shapeProps = createMemo<PieSectorShapeProps>(() => {
      const { animationElapsedTime, isAnimating: animating, isEntrance, fill } = sector.row;
      const sectorProps: PieSectorShapeProps = {
        ...entry(),
        fill,
        tabIndex: -1,
        index,
        isActive: isActive(),
        animationElapsedTime,
        isAnimating: animating,
        isEntrance,
        [DATA_ITEM_INDEX_ATTRIBUTE_NAME]: index,
        [DATA_ITEM_GRAPHICAL_ITEM_ID_ATTRIBUTE_NAME]: id,
      };
      /*
       * The theme active styles only apply to the default sector, or to an `activeShape` object on top of it.
       * A custom `shape` or `activeShape` function receives none of them,
       * and neither does the deprecated `inactiveShape` when it renders the active sector.
       */
      if (!isActive() || inactiveOption() != null) {
        return sectorProps;
      }
      const current = option();
      const activeStyles = indexedActiveStyles();
      return {
        ...sectorProps,
        ...getActiveStyleOverrides(
          current == null || current === Sector ? true : current,
          activeStyles[index % activeStyles.length],
          entry().payload,
        ),
      };
    });

    const boundary = createMouseBoundary(
      (event: MouseEvent) => onItemEnter(entry(), index)(event),
      (event: MouseEvent) => onItemLeave(entry(), index)(event),
      itemBoundaries,
    );
    const events = createMemo(() =>
      withMouseBoundary(
        adaptEventsOfChild(props, entry, () => index, itemDispatchEvents),
        boundary,
      ),
    );

    return (
      // Not a Layer: which handlers there are can change, and a component cannot spread a signal.
      <g
        tabindex={-1}
        class="recharts-layer recharts-pie-sector"
        {...events()}
        onClick={onItemClick(entry(), index)}
      >
        <Shape<PieSectorShapeProps, SVGPathElement>
          option={option()}
          DefaultShape={Sector}
          shapeProps={shapeProps()}
        />
      </g>
    );
  };

  // recharts always renders the root <Layer class="recharts-pie"> (with rootTabIndex)
  // even when hidden / empty; only the sectors and the children live behind the data
  // gate (`if (hide || sectors == null) return <Layer … />`, src/polar/Pie.tsx:1071-1074).
  // When there ARE sectors, recharts wraps that root Layer in <ZIndexLayer> (default 100)
  // so a `zIndex` prop relayers the whole pie into its portal. Following Bar's template,
  // the ZIndexLayer lives INSIDE the gate <Show> (never wrapping it) so an empty/
  // hidden pie mounts NO portal — the `fallback` renders the inline empty root Layer.
  //
  // One deviation: without a `data` prop the <Cell> rows ARE the data (recharts finds
  // them statically with `findAllByType`; Solid can only find them by creating the
  // children), so the fallback creates the children — to collect the cells, which then
  // produce the sectors — while the Pie is shown and has no data of its own.
  return (
    <>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
      <SetPolarLegendPayload id={id} legendPayload={legendPayload()} />
      <Show
        when={!merged.hide && polarLayout() ? sectors() : undefined}
        fallback={
          <Layer tabIndex={merged.rootTabIndex} class={layerClass()}>
            <Show when={!merged.hide && merged.data == null}>
              <PieChildren
                firstSector={undefined}
                startAngle={merged.startAngle}
                endAngle={merged.endAngle}
                onCells={updateCells}
              >
                {props.children}
              </PieChildren>
            </Show>
          </Layer>
        }
      >
        {(secs) => (
          <ZIndexLayer zIndex={merged.zIndex}>
            <Layer tabIndex={merged.rootTabIndex} class={layerClass()}>
              <Show when={sectorFillObjects().some((fillObject) => fillObject != null)}>
                <defs>
                  <For each={sectorFillObjects()} keyed={false}>
                    {(fillObject, index) => (
                      <Show when={fillObject()}>
                        {(definition) => (
                          <FillObjectDefinition
                            id={getEntryFillId(id, index)}
                            fillObject={definition()}
                            color={themedSectors()[index]?.fill}
                          />
                        )}
                      </Show>
                    )}
                  </For>
                </defs>
              </Show>
              <DataLabelThemeContextProvider value={resolveLabelTheme}>
                <DataLabelColorsContextProvider value={filledShapeLabelColors}>
                  <PolarLabelListContextProvider value={labelListEntries}>
                    {/* The sectors and labels wait for the cells of the children below: drawn
                        before, they would be drawn again once the cells arrive. */}
                    <Show when={cellsCollected()}>
                      <AnimatedItems
                        animationInput={secs()}
                        animationIdPrefix="recharts-pie-"
                        items={themedSectors()}
                        previousItemsRef={previousSectorsRef}
                        isAnimationActive={merged.isAnimationActive}
                        animationBegin={merged.animationBegin}
                        animationDuration={merged.animationDuration}
                        animationEasing={merged.animationEasing}
                        onAnimationStart={handleAnimationStart}
                        onAnimationEnd={handleAnimationEnd}
                        animationInterpolateFn={merged.animationInterpolateFn}
                        animationMatchBy={merged.animationMatchBy}
                        layout={untrack(() => polarLayout()) ?? "centric"}
                        renderFrame={(frame) => {
                          const rows = createSectorRows(frame);
                          return (
                            <Layer>
                              <For each={rows()} keyed={(sector) => sector.index}>
                                {(sector) => <PieSector row={sector()} />}
                              </For>
                            </Layer>
                          );
                        }}
                      />
                      <Show
                        when={isLabelListLabel(merged.label)}
                        fallback={
                          <Show when={merged.label && !isAnimating()}>
                            <PieLabels
                              sectors={themedSectors()}
                              presentationProps={presentationProps()}
                              label={merged.label}
                              labelLine={merged.labelLine}
                              dataKey={merged.dataKey}
                            />
                          </Show>
                        }
                      >
                        <LabelListFromLabelProp
                          label={isLabelListLabel(merged.label) ? merged.label : undefined}
                        />
                      </Show>
                    </Show>
                    <PieChildren
                      firstSector={secs()[0]}
                      startAngle={merged.startAngle}
                      endAngle={merged.endAngle}
                      onCells={updateCells}
                    >
                      {props.children}
                    </PieChildren>
                  </PolarLabelListContextProvider>
                </DataLabelColorsContextProvider>
              </DataLabelThemeContextProvider>
            </Layer>
          </ZIndexLayer>
        )}
      </Show>
    </>
  );
}
