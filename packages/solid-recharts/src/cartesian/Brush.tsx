// Ported from recharts 3.11.3 src/cartesian/Brush.tsx.
//
// A draggable data-window control rendered below the plot area. It registers its
// height into the brush slice (the offset reserves that space), maps the current
// dataStartIndex/dataEndIndex to pixel positions via a scalePoint over the data
// indices, and renders a background, a draggable slide, two travellers and the
// start/end tick text. Dragging a traveller or the slide dispatches
// setDataStartEndIndexes, which re-filters every graphical item's data window.
//
// Deviations:
//  - The React class component becomes signals, and its `getDerivedStateFromProps` a writable memo.
//  - `children` are graphical items instead of a chart: they render under PanoramaContextProvider,
//    and RootSurface routes them to a nested Surface at the brush rect.
//  - There is no element form of `traveller` (a Solid element can't be cloned): use the render function.
//  - Touch moves are listened to on the window, like mouse moves.
import { createMemo, createSignal, onCleanup, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { scalePoint } from "d3-scale";
import { useAppSelector, useAppStore } from "../state/hooks";
import { isStringifiable } from "./CartesianAxis";
import { Layer } from "../container/Layer";
import { isRenderableText, Text, type RenderableText } from "../component/Text";
import { RootSurface } from "../container/RootSurface";
import { PanoramaContextProvider } from "../context/PanoramaContext";
import { selectChartDataWithIndexes } from "../state/selectors/dataSelectors";
import { selectBrushDimensions } from "../state/selectors/brushSelectors";
import { ChartData } from "../state/chartDataSlice";
import { DataKey, Padding } from "../util/types";
import { getValueByDataKey } from "../util/ChartUtils";
import { isNumber, isNotNil } from "../util/DataUtils";
import { type CamelSvgProps, pickSvgPropertiesKeepCase } from "../util/svgPropertiesNoEvents";
import { shallowEqual } from "../util/ShallowEqual";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { type ColorStyles2D, useThemeFillObject, withFillColor } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import type { RechartsFill } from "../fill/RechartsFill";
import { splitFill, useFillPaint } from "../fill/fillDefinitions";
import { useBrushChartSynchronisation } from "../synchronisation/useChartSynchronisation";

export type BrushTickFormatter = (value: unknown, index: number) => string | number;
type BrushTravellerId = "startX" | "endX";

type BrushStyleProps = Pick<ColorStyles2D, "fill" | "stroke">;

/** The SVG props of a Brush. They are passed on to a custom `traveller`. */
type BrushSvgProps = Omit<
  CamelSvgProps<JSX.GSVGAttributes<SVGGElement>>,
  `on${string}` | "children" | "class" | "fill" | "height" | "ref" | "stroke" | "width" | "x" | "y"
>;

/**
 * The props that a custom `traveller` gets: its position and size, and the SVG props of the Brush.
 */
export type BrushTravellerProps = BrushSvgProps &
  BrushStyleProps & {
    x: number;
    y: number;
    width: number;
    height: number;
    class?: string;
  };

export type BrushTravellerType = (props: BrushTravellerProps) => JSX.Element;

export interface BrushProps extends BrushSvgProps {
  dataKey?: DataKey<unknown>;
  /** Explicit x; defaults to the plot's left edge. */
  x?: number;
  /** Explicit y; defaults to just below the plot area. */
  y?: number;
  /** Explicit width; defaults to the plot width. */
  width?: number;
  /** @defaultValue 40 */
  height?: number;
  /** @defaultValue 5 */
  travellerWidth?: number;
  /**
   * Render function for each draggable handle (the "traveller") at the start and end of the selection.
   * Defaults to a small rectangle with two lines.
   */
  traveller?: BrushTravellerType;
  /** Number of data points to skip between chart refreshes. @defaultValue 1 */
  gap?: number;
  padding?: Padding;
  /**
   * The fill of the brush background: a color, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. The travellers use the plain color.
   *
   * @example <Brush fill={{ color: "#fff", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  stroke?: string;
  startIndex?: number;
  endIndex?: number;
  tickFormatter?: BrushTickFormatter;
  /**
   * Custom accessible label of the travellers. If not provided, it is generated from the data
   * at the current start and end index.
   */
  ariaLabel?: string;
  /** Always show the start/end text (not only while interacting). @defaultValue false */
  alwaysShowText?: boolean;
  /** Extra vertical offset added to the brush's y position. @defaultValue 0 */
  dy?: number;
  onChange?: (next: { startIndex: number; endIndex: number }) => void;
  /** Fired once at the end of a drag (mouseup/touchend or leave timeout). */
  onDragEnd?: (next: { startIndex: number; endIndex: number }) => void;
  /** Delay (ms) before a drag ends when the pointer leaves the brush. @defaultValue 1000 */
  leaveTimeOut?: number;
  class?: string;
  id?: string;
  /**
   * Panorama: graphical items (e.g. <Line/>) mirrored inside the brush as an
   * overview of the FULL dataset. Rendered under PanoramaContextProvider, so they
   * use isPanorama=true (full data range + the brush viewBox).
   */
  children?: JSX.Element;
}

export const brushDefaultProps = {
  height: 40,
  travellerWidth: 5,
  gap: 1,
  padding: { top: 1, right: 1, bottom: 1, left: 1 },
  alwaysShowText: false,
  leaveTimeOut: 1000,
} as const satisfies Partial<BrushProps>;

const defaultLegacyBrushThemeProps: BrushStyleProps = {
  fill: "#fff",
  stroke: "#666",
};

const range0 = (n: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(i);
  }
  return out;
};

// Binary search: which data index does pixel `x` fall in? (recharts getIndexInRange)
function getIndexInRange(valueRange: number[], x: number): number {
  let start = 0;
  let end = valueRange.length - 1;
  while (end - start > 1) {
    const middle = Math.floor((start + end) / 2);
    const middleValue = valueRange[middle];
    if (middleValue != null && middleValue > x) {
      end = middle;
    } else {
      start = middle;
    }
  }
  const endValue = valueRange[end];
  return endValue != null && x >= endValue ? end : start;
}

// Map traveller pixel positions to {startIndex, endIndex} with gap snapping.
function getIndex({
  startX,
  endX,
  scaleValues,
  gap,
  dataLength,
}: {
  startX: number;
  endX: number;
  scaleValues: number[];
  gap: number;
  dataLength: number;
}): { startIndex: number; endIndex: number } {
  const lastIndex = dataLength - 1;
  const minIndex = getIndexInRange(scaleValues, Math.min(startX, endX));
  const maxIndex = getIndexInRange(scaleValues, Math.max(startX, endX));
  return {
    startIndex: minIndex - (minIndex % gap),
    endIndex: maxIndex === lastIndex ? lastIndex : maxIndex - (maxIndex % gap),
  };
}

/**
 * recharts `getTextOfTick` (Brush.tsx:375-380): the raw value (a Date, a boolean, null, …) goes to
 * `tickFormatter` and, without one, straight into `<Text>`, which stringifies it (`children.toString()`)
 * and renders nothing for a nullish child. The port's `Text` takes `RenderableText`, so any other value
 * is stringified here, at the `Text` boundary.
 */
function getTextOfTick(
  data: ChartData,
  index: number,
  dataKey: DataKey<unknown> | undefined,
  tickFormatter: BrushTickFormatter | undefined,
): RenderableText {
  const value: unknown = getValueByDataKey(data[index], dataKey, index);
  const text = typeof tickFormatter === "function" ? tickFormatter(value, index) : value;
  return isRenderableText(text) ? text : stringifyValue(text);
}

const stringifyValue = (value: unknown): string | undefined =>
  isStringifiable(value) ? String(value) : undefined;

function getNameFromUnknown(value: unknown): string | undefined {
  if (
    isNotNil(value) &&
    typeof value === "object" &&
    "name" in value &&
    typeof value.name === "string"
  ) {
    return value.name;
  }
  return undefined;
}

function getAriaLabelText(
  data: ChartData,
  index: number,
  dataKey: DataKey<unknown> | undefined,
): string | undefined {
  const name = getNameFromUnknown(data[index]);
  if (name != null) {
    return name;
  }
  if (dataKey == null) {
    return undefined;
  }
  const value: unknown = getValueByDataKey(data[index], dataKey);
  return stringifyValue(value);
}

function getAriaLabel(
  data: ChartData,
  startIndex: number,
  endIndex: number,
  dataKey: DataKey<unknown> | undefined,
): string | undefined {
  const start = getAriaLabelText(data, startIndex, dataKey);
  const end = getAriaLabelText(data, endIndex, dataKey);
  if (start == null || end == null) {
    return undefined;
  }
  return `Min value: ${start}, Max value: ${end}`;
}

function DefaultTraveller(props: {
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string | undefined;
}): JSX.Element {
  const lineY = (): number => Math.floor(props.y + props.height / 2) - 1;
  return (
    <>
      <rect
        x={props.x}
        y={props.y}
        width={props.width}
        height={props.height}
        fill={props.stroke}
        stroke="none"
      />
      <line
        x1={props.x + 1}
        y1={lineY()}
        x2={props.x + props.width - 1}
        y2={lineY()}
        fill="none"
        stroke="#fff"
      />
      <line
        x1={props.x + 1}
        y1={lineY() + 2}
        x2={props.x + props.width - 1}
        y2={lineY() + 2}
        fill="none"
        stroke="#fff"
      />
    </>
  );
}

/** Traveller pixels pinned by a drag or a data change; `null` follows the stored index. */
type TravellerPixels = { start: number | null; end: number | null };
const UNPINNED: TravellerPixels = { start: null, end: null };

export const Brush = (props: BrushProps): JSX.Element => {
  const store = useAppStore();
  const merged = resolveDefaultProps(props, brushDefaultProps);

  const ownStyles: BrushStyleProps = {
    get fill() {
      return splitFill(props.fill).color;
    },
    get stroke() {
      return props.stroke;
    },
  };
  const activeTheme = useRechartsTheme();
  const themeProps = useBackwardsCompatibleTheme<BrushStyleProps>(
    (theme) => withFillColor(theme.brush),
    () => ownStyles,
    defaultLegacyBrushThemeProps,
  );
  const stroke = (): string | undefined => themeProps().stroke;
  // Without a fill of its own, the background paints with the fill object of the theme, if there is one
  const themeFillObject = useThemeFillObject((theme) => theme.brush);
  const background = useFillPaint(
    () => props.fill ?? themeFillObject(),
    () => themeProps().fill,
    "recharts-brush-fill",
  );

  const dimensions = useAppSelector(selectBrushDimensions);
  const dataState = useAppSelector(selectChartDataWithIndexes);

  const data = (): ChartData => dataState()?.chartData ?? [];
  const startIndex = (): number => dataState()?.dataStartIndex ?? 0;
  const endIndex = (): number => dataState()?.dataEndIndex ?? 0;

  // The brush's own pixel rect (x/width come from the chart offset unless overridden).
  const x = (): number => merged.x ?? dimensions()?.x ?? 0;
  const y = (): number => (merged.y ?? dimensions()?.y ?? 0) + (merged.dy ?? 0);
  const width = (): number => merged.width ?? dimensions()?.width ?? 0;

  // The brush settings, so the offset reserves `height` at the bottom: registered while mounted
  // (state/registry.ts), as recharts' `BrushSettingsDispatcher` dispatches them (Brush.tsx:1189-1197).
  store?.actions.brush.registerBrushSettings(() => ({
    x: merged.x,
    y: merged.y,
    width: merged.width,
    height: merged.height,
    padding: { ...merged.padding },
  }));

  // The controlled indexes: the chartData slice applies them when they change and when the chart data
  // changes (which resets the stored indexes), as recharts' effect does (Brush.tsx:1135-1143). A drag
  // writes the stored indexes, and they are not undone until one of those changes again.
  store?.actions.chartData.registerBrushIndexes(() => ({
    startIndex: merged.startIndex,
    endIndex: merged.endIndex,
  }));

  useBrushChartSynchronisation();

  // scalePoint over the data indices → pixel positions across the brush width.
  const scale = createMemo(() => {
    const len = data().length;
    if (len === 0 || width() <= 0) {
      return null;
    }
    return scalePoint<number>()
      .domain(range0(len))
      .range([x(), x() + width() - merged.travellerWidth]);
  });
  const scaleValues = createMemo<number[]>(
    () => {
      const sc = scale();
      return sc
        ? sc
            .domain()
            .map((d) => sc(d))
            .filter(isNotNil)
        : [];
    },
    { equals: shallowEqual },
  );

  // Interaction state.
  const [isTravellerMoving, setIsTravellerMoving] = createSignal(false);
  const [isSlideMoving, setIsSlideMoving] = createSignal(false);
  const [isTextActive, setIsTextActive] = createSignal(false);
  const [isTravellerFocused, setIsTravellerFocused] = createSignal(false);
  const [movingTravellerId, setMovingTravellerId] = createSignal<BrushTravellerId | null>(null);
  let dragStartPageX = 0;

  // Traveller pixels are derived from the current indexes via the scale, until a drag or
  // the keyboard moves a traveller: then both of them keep their exact pixels.
  //
  // Recharts keeps the exact pixel positions reached during a drag, even if the
  // movement did not cross an index boundary (v3.10: the controlled-index trackers are
  // initialised up front, so releasing the mouse no longer snaps the slide back). Its
  // `getDerivedStateFromProps` (Brush.tsx:677-756) re-syncs startX/endX from the indices only when
  //  1. the data array identity changes,
  //  2. the brush's x / width / travellerWidth change, or
  //  3. a controlled startIndex / endIndex prop changed since the last sync — and then
  //     only while the user is NOT interacting, so a controlled `onChange` round-trip
  //     does not fight an active drag (the pending change applies once it ends).
  // The pinned pixels are that function: a writable memo whose previous inputs are held in plain
  // variables, and which a drag writes.
  let prevChartData: ChartData | undefined = untrack(() => dataState()?.chartData);
  let prevX = untrack(x);
  let prevWidth = untrack(width);
  let prevTravellerWidth = untrack(() => merged.travellerWidth);
  let prevStartIndexControlled = untrack(() => merged.startIndex);
  let prevEndIndexControlled = untrack(() => merged.endIndex);
  const [pinned, setPinned] = createSignal<TravellerPixels>((current = UNPINNED) => {
    const chartData = dataState()?.chartData;
    const nextX = x();
    const nextWidth = width();
    const nextTravellerWidth = merged.travellerWidth;
    const startIndexControlled = merged.startIndex;
    const endIndexControlled = merged.endIndex;
    const interacting =
      isSlideMoving() || isTravellerMoving() || isTravellerFocused() || isTextActive();
    if (chartData !== prevChartData) {
      const firstData = prevChartData == null;
      const controlledChanged =
        startIndexControlled !== prevStartIndexControlled ||
        endIndexControlled !== prevEndIndexControlled;
      prevChartData = chartData;
      prevX = nextX;
      prevWidth = nextWidth;
      prevTravellerWidth = nextTravellerWidth;
      prevStartIndexControlled = startIndexControlled;
      prevEndIndexControlled = endIndexControlled;
      // As recharts' createScale: the travellers go where the stored indexes are when the Brush
      // renders the new data. New data resets them to the whole range, and recharts applies the
      // controlled indexes again only in the effect after that render, which does not move the travellers
      // back (recharts 3.11.3 in Chromium: travellers at both ends, labels at the controlled range).
      // The slice applies them in the same flush, so the whole range is computed here. When the Brush
      // gets its first data with the chart, or its controlled indexes changed with the data, recharts'
      // effect ran before that render, and the travellers go to the stored indexes.
      const sc = scale();
      if (sc == null || chartData == null) {
        return UNPINNED;
      }
      return firstData || controlledChanged
        ? { start: sc(startIndex()) ?? 0, end: sc(endIndex()) ?? 0 }
        : { start: sc(0) ?? 0, end: sc(chartData.length - 1) ?? 0 };
    }
    if (nextWidth !== prevWidth || nextX !== prevX || nextTravellerWidth !== prevTravellerWidth) {
      prevX = nextX;
      prevWidth = nextWidth;
      prevTravellerWidth = nextTravellerWidth;
      return UNPINNED;
    }
    if (interacting) {
      return current;
    }
    let next = current;
    if (startIndexControlled != null && startIndexControlled !== prevStartIndexControlled) {
      prevStartIndexControlled = startIndexControlled;
      next = { ...next, start: null };
    }
    if (endIndexControlled != null && endIndexControlled !== prevEndIndexControlled) {
      prevEndIndexControlled = endIndexControlled;
      next = { ...next, end: null };
    }
    return next;
  });
  const startX = createMemo<number>(() => {
    const o = pinned().start;
    if (o != null) {
      return o;
    }
    const sc = scale();
    return sc ? (sc(startIndex()) ?? 0) : 0;
  });
  const endX = createMemo<number>(() => {
    const o = pinned().end;
    if (o != null) {
      return o;
    }
    const sc = scale();
    return sc ? (sc(endIndex()) ?? 0) : 0;
  });

  const onChange = (next: { startIndex: number; endIndex: number }): void => {
    if (next.startIndex === startIndex() && next.endIndex === endIndex()) {
      return;
    }
    merged.onChange?.(next);
    store?.actions.chartData.setDataStartEndIndexes(next);
  };

  // ---- Drag wiring (mouse + touch) ----
  // pageX from a mouse event or the first changed touch (null if neither).
  const getPageX = (e: MouseEvent | TouchEvent): number | null => {
    if ("changedTouches" in e) {
      const t = e.changedTouches[0];
      return t ? t.pageX : null;
    }
    return e.pageX;
  };

  // Pins both travellers, also the one that did not move: once they cross each other, the index
  // that a traveller would be derived from belongs to the other one.
  const moveTravellers = (nextStartX: number, nextEndX: number): void => {
    setPinned({ start: nextStartX, end: nextEndX });
    onChange(
      getIndex({
        startX: nextStartX,
        endX: nextEndX,
        scaleValues: scaleValues(),
        gap: merged.gap,
        dataLength: data().length,
      }),
    );
  };

  const handleTravellerMove = (pageX: number): void => {
    const id = movingTravellerId();
    const vals = scaleValues();
    if (id == null || vals.length === 0) {
      return;
    }
    const curStartX = startX();
    const curEndX = endX();
    const prevValue = id === "startX" ? curStartX : curEndX;
    let delta = pageX - dragStartPageX;
    if (delta > 0) {
      delta = Math.min(delta, x() + width() - merged.travellerWidth - prevValue);
    } else if (delta < 0) {
      delta = Math.max(delta, x() - prevValue);
    }
    const nextValue = prevValue + delta;
    dragStartPageX = pageX;
    moveTravellers(id === "startX" ? nextValue : curStartX, id === "endX" ? nextValue : curEndX);
  };

  const handleSlideMove = (pageX: number): void => {
    const vals = scaleValues();
    if (vals.length === 0) {
      return;
    }
    let delta = pageX - dragStartPageX;
    const sx = startX();
    const ex = endX();
    if (delta > 0) {
      delta = Math.min(
        delta,
        x() + width() - merged.travellerWidth - ex,
        x() + width() - merged.travellerWidth - sx,
      );
    } else if (delta < 0) {
      delta = Math.max(delta, x() - sx, x() - ex);
    }
    dragStartPageX = pageX;
    moveTravellers(sx + delta, ex + delta);
  };

  const clearLeaveTimer = (): void => {
    clearTimeout(leaveTimer);
    leaveTimer = undefined;
  };

  const handleWindowMove = (e: MouseEvent | TouchEvent): void => {
    clearLeaveTimer();
    const pageX = getPageX(e);
    if (pageX == null) {
      return;
    }
    if (isTravellerMoving()) {
      handleTravellerMove(pageX);
    } else if (isSlideMoving()) {
      handleSlideMove(pageX);
    }
  };
  const handleWindowUp = (): void => {
    const wasDragging = isTravellerMoving() || isSlideMoving();
    setIsTravellerMoving(false);
    setIsSlideMoving(false);
    detachListeners();
    clearLeaveTimer();
    if (wasDragging) {
      merged.onDragEnd?.({ startIndex: startIndex(), endIndex: endIndex() });
    }
  };

  // recharts: leaving the brush mid-drag ends the drag after `leaveTimeOut` ms.
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  const handleLeaveWrapper = (): void => {
    if (isTravellerMoving() || isSlideMoving()) {
      leaveTimer = setTimeout(handleWindowUp, merged.leaveTimeOut);
    }
  };
  const attachListeners = (): void => {
    window.addEventListener("mousemove", handleWindowMove, true);
    window.addEventListener("mouseup", handleWindowUp, true);
    window.addEventListener("touchmove", handleWindowMove, true);
    window.addEventListener("touchend", handleWindowUp, true);
  };
  const detachListeners = (): void => {
    window.removeEventListener("mousemove", handleWindowMove, true);
    window.removeEventListener("mouseup", handleWindowUp, true);
    window.removeEventListener("touchmove", handleWindowMove, true);
    window.removeEventListener("touchend", handleWindowUp, true);
  };
  onCleanup(() => {
    clearLeaveTimer();
    detachListeners();
  });

  const startTravellerDrag = (id: BrushTravellerId, e: MouseEvent | TouchEvent): void => {
    const pageX = getPageX(e);
    if (pageX == null) {
      return;
    }
    setIsSlideMoving(false);
    setIsTravellerMoving(true);
    setMovingTravellerId(id);
    dragStartPageX = pageX;
    attachListeners();
  };
  const startSlideDrag = (e: MouseEvent | TouchEvent): void => {
    const pageX = getPageX(e);
    if (pageX == null) {
      return;
    }
    setIsTravellerMoving(false);
    setIsSlideMoving(true);
    dragStartPageX = pageX;
    attachListeners();
  };

  const moveTravellerByKeyboard = (direction: -1 | 1, id: BrushTravellerId): void => {
    const vals = scaleValues();
    const lastIndex = data().length - 1;
    const curStartX = startX();
    const curEndX = endX();
    // The travellers can be dragged past each other, so the left one holds startIndex whatever its id.
    const otherX = id === "startX" ? curEndX : curStartX;
    const isLeftTraveller = id === "startX" ? curStartX <= curEndX : curEndX < curStartX;
    const currentIndex = isLeftTraveller ? startIndex() : endIndex();
    if (currentIndex < 0 || currentIndex > lastIndex) {
      return;
    }

    // Step to the next index on the `gap` grid, as dragging does. The last index stays reachable.
    const steps = (currentIndex + direction) / merged.gap;
    const newIndex = Math.min(
      (direction > 0 ? Math.ceil(steps) : Math.floor(steps)) * merged.gap,
      lastIndex,
    );
    if (newIndex < 0 || newIndex === currentIndex) {
      return;
    }
    const newScaleValue = vals[newIndex];
    if (newScaleValue == null) {
      return;
    }

    // Prevent travellers from being on top of each other or overlapping
    if (isLeftTraveller ? newScaleValue >= otherX : newScaleValue <= otherX) {
      return;
    }

    moveTravellers(
      id === "startX" ? newScaleValue : curStartX,
      id === "endX" ? newScaleValue : curEndX,
    );
  };

  const onTravellerKeyDown = (id: BrushTravellerId, e: KeyboardEvent): void => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    moveTravellerByKeyboard(e.key === "ArrowRight" ? 1 : -1, id);
  };

  const showText = (): boolean =>
    isTextActive() ||
    isSlideMoving() ||
    isTravellerMoving() ||
    isTravellerFocused() ||
    merged.alwaysShowText;

  const slideX = (): number => Math.min(startX(), endX()) + merged.travellerWidth;
  const slideWidth = (): number => Math.max(Math.abs(endX() - startX()) - merged.travellerWidth, 0);

  const ariaLabel = (): string | undefined =>
    merged.ariaLabel || getAriaLabel(data(), startIndex(), endIndex(), merged.dataKey);

  /** A custom traveller gets the plain colors, and no colors from a theme. */
  const getCustomTravellerProps = (travellerX: number): BrushTravellerProps => {
    const { fill, stroke: travellerStroke } = activeTheme() == null ? themeProps() : ownStyles;
    const travellerProps: BrushTravellerProps = {
      ...pickSvgPropertiesKeepCase(props),
      x: Math.max(travellerX, x()),
      y: y(),
      width: merged.travellerWidth,
      height: merged.height,
    };
    delete travellerProps.fill;
    delete travellerProps.stroke;
    if (fill !== undefined) {
      travellerProps.fill = fill;
    }
    if (travellerStroke !== undefined) {
      travellerProps.stroke = travellerStroke;
    }
    return travellerProps;
  };

  const renderTraveller = (id: BrushTravellerId, travellerX: () => number): JSX.Element => (
    <Layer
      class="recharts-brush-traveller"
      tabIndex={0}
      role="slider"
      aria-label={ariaLabel()}
      aria-valuenow={travellerX()}
      onMouseEnter={() => setIsTextActive(true)}
      onMouseLeave={() => setIsTextActive(false)}
      onMouseDown={(e) => startTravellerDrag(id, e)}
      onTouchStart={(e) => startTravellerDrag(id, e)}
      onKeyDown={(e) => onTravellerKeyDown(id, e)}
      onFocus={() => setIsTravellerFocused(true)}
      onBlur={() => setIsTravellerFocused(false)}
      style={{ cursor: "col-resize" }}
    >
      {props.traveller != null ? (
        props.traveller(getCustomTravellerProps(travellerX()))
      ) : (
        <DefaultTraveller
          x={Math.max(travellerX(), x())}
          y={y()}
          width={merged.travellerWidth}
          height={merged.height}
          stroke={stroke()}
        />
      )}
    </Layer>
  );

  const valid = (): boolean =>
    data().length > 0 &&
    isNumber(x()) &&
    isNumber(y()) &&
    isNumber(width()) &&
    isNumber(merged.height) &&
    width() > 0 &&
    merged.height > 0;

  return (
    <Show when={valid()}>
      <Layer
        class={["recharts-brush", merged.class]}
        style={{ "user-select": "none" }}
        onMouseLeave={handleLeaveWrapper}
      >
        <Show when={background.hasDefinition()}>
          <defs>{background.renderDefinition()}</defs>
        </Show>
        {/* Background */}
        <rect
          stroke={stroke()}
          fill={background.paint()}
          x={x()}
          y={y()}
          width={width()}
          height={merged.height}
        />
        {/* Panorama: mirror the brush's children inside the brush rect, in the
            isPanorama context (RootSurface routes them to the brush surface; they
            read the full data range + the brush viewBox). Opt-in via children.
            No ClipPathProvider here: recharts' compact chart has none, so
            useClipPathId inside the panorama falls through to the MAIN chart's
            provider and the DOM keeps a single clipPath (chartDimensions parity). */}
        <Show when={props.children != null}>
          <PanoramaContextProvider>
            <RootSurface otherAttributes={null} title={undefined} desc={undefined}>
              {props.children}
            </RootSurface>
          </PanoramaContextProvider>
        </Show>
        {/* Slide (the selected window) */}
        <rect
          class="recharts-brush-slide"
          onMouseEnter={() => setIsTextActive(true)}
          onMouseLeave={() => setIsTextActive(false)}
          onMouseDown={(e) => startSlideDrag(e)}
          onTouchStart={(e) => startSlideDrag(e)}
          style={{ cursor: "move" }}
          stroke="none"
          fill={stroke()}
          fill-opacity={0.2}
          x={slideX()}
          y={y()}
          width={slideWidth()}
          height={merged.height}
        />
        {renderTraveller("startX", startX)}
        {renderTraveller("endX", endX)}
        {/* Start/end text */}
        <Show when={showText()}>
          <Layer class="recharts-brush-texts">
            <Text
              textAnchor="end"
              verticalAnchor="middle"
              pointerEvents="none"
              x={Math.min(startX(), endX()) - 5}
              y={y() + merged.height / 2}
              fill={stroke()}
            >
              {getTextOfTick(data(), startIndex(), merged.dataKey, merged.tickFormatter)}
            </Text>
            <Text
              textAnchor="start"
              verticalAnchor="middle"
              pointerEvents="none"
              x={Math.max(startX(), endX()) + merged.travellerWidth + 5}
              y={y() + merged.height / 2}
              fill={stroke()}
            >
              {getTextOfTick(data(), endIndex(), merged.dataKey, merged.tickFormatter)}
            </Text>
          </Layer>
        </Show>
      </Layer>
    </Show>
  );
};
