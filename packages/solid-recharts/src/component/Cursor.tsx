// Ported from recharts 3.11.3 src/component/Cursor.tsx.
//
// Draws the default cursor highlight: a Curve (line) for Line/Area/Composed
// charts, a band Rectangle for BarChart, a Cross for ScatterChart, and a Sector
// for radial-layout charts. `cursor` is acted on as a boolean (show/hide) plus an
// optional SVG-props object (className/styling), or as a function that draws a custom
// cursor from the same props that recharts clones into a cursor element. Solid deviations: `clsx` →
// `class={[...]}`; the connected `Cursor` resolves context then delegates to
// `CursorInternal`, which (like recharts) takes fully-resolved props so it can be
// rendered standalone in tests; all reactive reads live in a tracking memo that
// returns plain shape DATA, so the <Show> children read only plain properties.
import { createMemo, Show, untrack } from "solid-js";
import { Dynamic, type JSX } from "@solidjs/web";
import {
  ChartOffsetInternal,
  Coordinate,
  isPolarCoordinate,
  LayoutType,
  PolarCoordinate,
  RectanglePosition,
  TooltipEventType,
  WithFillObject,
} from "../util/types";
import { Curve } from "../shape/Curve";
import { Cross } from "../shape/Cross";
import { Rectangle } from "../shape/Rectangle";
import { Sector } from "../shape/Sector";
import { getCursorPoints } from "../util/cursor/getCursorPoints";
import { getCursorRectangle } from "../util/cursor/getCursorRectangle";
import { getRadialCursorPoints } from "../util/cursor/getRadialCursorPoints";
import { useChartLayout, useOffsetInternal } from "../context/chartLayoutContext";
import { useTooltipAxisBandSize } from "../context/useTooltipAxis";
import { useAppSelector, useAppStore } from "../state/hooks";
import { selectChartName } from "../state/selectors/rootPropsSelectors";
import { selectIsZoomed } from "../state/selectors/zoomSelectors";
import { useClipPathId } from "../container/ClipPathProvider";
import { TooltipIndex, TooltipPayload } from "../state/tooltipSlice";
import { ZIndexLayer, type ZIndexable } from "../zIndex/ZIndexLayer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { type ColorStyles2D, withFillColor } from "../theme/themeFill";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import {
  type CamelSvgProps,
  svgPropertiesNoEventsFromUnknownKeepCase,
} from "../util/svgPropertiesNoEvents";

/**
 * What a custom cursor receives. The geometry depends on the chart: `points` is the line of most
 * charts, `x`/`y`/`width`/`height` the band of a BarChart (the plot area in other charts),
 * `x`/`y` the center of the cross in a ScatterChart, and the polar fields a sector.
 * @public
 */
export type CustomCursorProps = Partial<Omit<ChartOffsetInternal, "width" | "height">> &
  Partial<RectanglePosition> & {
    class: string;
    payload: TooltipPayload;
    payloadIndex: TooltipIndex | undefined;
    pointerEvents: "none";
    stroke?: string;
    fill?: string;
    points?: ReadonlyArray<Coordinate>;
    cx?: number;
    cy?: number;
    startAngle?: number;
    endAngle?: number;
    innerRadius?: number;
    outerRadius?: number;
  };

/**
 * `false` hides the cursor; the default (`true`) draws the shape below. An object is the configuration of
 * the cursor: SVG props for that shape. A function draws a custom cursor (recharts takes an element there).
 * @public
 */
export type CursorDefinition =
  | boolean
  | ((props: CustomCursorProps) => JSX.Element)
  | WithFillObject<CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>>;

export interface CursorProps extends ZIndexable {
  cursor: CursorDefinition;
  tooltipEventType: TooltipEventType;
  coordinate: Coordinate | PolarCoordinate | undefined;
  payload: TooltipPayload;
  index: TooltipIndex | undefined;
}

export type CursorConnectedProps = CursorProps & {
  tooltipAxisBandSize: number;
  layout: LayoutType;
  offset: ChartOffsetInternal;
  chartName: string;
};

// Keep each chart's default cursor shapes reachable from that chart alone. Only a polar chart draws the
// sector: recharts has no polar view box, hence no polar coordinate, without polar options
// (polarAxisSelectors.ts:157-174). The public standalone cursor supports all shapes, including charts
// supplied by a custom store.
export const allShapes = { Rectangle, Cross, Curve, Sector };
export type CursorShapes = Partial<typeof allShapes>;
export const axisCursorShapes = { Curve };
export const polarCursorShapes = { Curve, Sector };

const legacyCursorStyle: ColorStyles2D = {
  stroke: "#ccc",
  fill: "#ccc",
};

type CursorShape =
  | { kind: "rect"; rect: RectanglePosition }
  | { kind: "curve"; points: ReadonlyArray<Coordinate> | undefined }
  | { kind: "cross"; coordinate: Coordinate }
  | {
      kind: "sector";
      cx: number;
      cy: number;
      startAngle: number;
      endAngle: number;
      radius: number;
    }
  | null;

/**
 * The shared cursor class, with an optional extra class from an object-form `cursor` appended
 * (the shape components type `class` as a plain string, so this is joined rather than passed as an array).
 */
function cursorClass(cursor: CursorDefinition): string {
  if (typeof cursor === "object" && cursor != null && typeof cursor.class === "string") {
    return `recharts-tooltip-cursor ${cursor.class}`;
  }
  return "recharts-tooltip-cursor";
}

/**
 * Connected (fully-resolved) cursor. Mirrors recharts' `CursorInternal`: takes
 * layout/offset/chartName/tooltipAxisBandSize directly so tests can render it
 * standalone inside an <svg>.
 */
export function CursorInternal(props: CursorConnectedProps): JSX.Element {
  return renderCursor(props, allShapes);
}

/**
 * False when the cursor draws nothing: no `cursor`, no coordinate, or a tooltip of the items outside of a
 * ScatterChart (recharts' `CursorInternal` returns null then, src/component/Cursor.tsx:111-113).
 */
export function isCursorDrawn(
  cursor: Pick<CursorConnectedProps, "cursor" | "coordinate" | "tooltipEventType"> & {
    chartName: string | undefined;
  },
): boolean {
  return (
    Boolean(cursor.cursor) &&
    cursor.coordinate != null &&
    (cursor.chartName === "ScatterChart" || cursor.tooltipEventType === "axis")
  );
}

function renderCursor(props: CursorConnectedProps, shapes: CursorShapes): JSX.Element {
  // All reactive reads happen in this memo (a tracking scope); it returns plain
  // shape DATA so the <Show> children below only read plain object properties.
  const cursorShape = createMemo<CursorShape>(() => {
    const coordinate = props.coordinate;
    if (coordinate == null || !isCursorDrawn(props)) {
      return null;
    }
    if (props.chartName === "ScatterChart") {
      return { kind: "cross", coordinate };
    }
    if (props.chartName === "BarChart") {
      return {
        kind: "rect",
        rect: getCursorRectangle(props.layout, coordinate, props.offset, props.tooltipAxisBandSize),
      };
    }
    if (props.layout === "radial" && isPolarCoordinate(coordinate)) {
      const { cx, cy, radius, startAngle, endAngle } = getRadialCursorPoints(coordinate);
      return {
        kind: "sector",
        cx: cx ?? 0,
        cy: cy ?? 0,
        startAngle: startAngle ?? 0,
        endAngle: endAngle ?? 0,
        radius: radius ?? 0,
      };
    }
    const points = getCursorPoints(props.layout, coordinate, props.offset);
    // A polar chart can receive a cartesian coordinate through sync. Custom cursors
    // still receive the payload and index even when the default curve has no points.
    return { kind: "curve", points: Array.isArray(points) ? points : undefined };
  });

  // One accessor per shape kind so each <Show> child reads it INSIDE the returned JSX
  // (where reads track). Not memos: <Show> memoizes its condition already.
  const rect = () => {
    const s = cursorShape();
    return s?.kind === "rect" ? s.rect : null;
  };
  const curvePoints = () => {
    const s = cursorShape();
    return s?.kind === "curve" ? s.points : null;
  };
  const cross = () => {
    const s = cursorShape();
    return s?.kind === "cross" ? s.coordinate : null;
  };
  const sector = () => {
    const s = cursorShape();
    return s?.kind === "sector" ? s : null;
  };
  const cls = (): string => cursorClass(props.cursor);

  const theme = useRechartsTheme();
  // Split in two, because the geometry goes in between: it wins over the legacy style and the plot area,
  // and the `cursor` object wins over everything.
  const baseProps = createMemo((): Record<string, unknown> => ({
    ...(theme() == null ? legacyCursorStyle : {}),
    pointerEvents: "none",
    ...props.offset,
  }));
  const ownProps = createMemo((): Record<string, unknown> => {
    if (typeof props.cursor === "function") {
      return {};
    }
    const explicitProps = svgPropertiesNoEventsFromUnknownKeepCase(props.cursor) ?? {};
    const themedCursor = theme()?.cursor;
    if (themedCursor == null) {
      return explicitProps;
    }
    const ownStyle: Record<string, unknown> = {
      ...explicitProps,
      // The cross of a ScatterChart is two lines, so it takes the color of a fill object
      ...(props.chartName === "ScatterChart" ? withFillColor(themedCursor) : themedCursor),
    };
    for (const [key, value] of Object.entries(explicitProps)) {
      if (value !== undefined) {
        ownStyle[key] = value;
      }
    }
    return ownStyle;
  });

  /*
   * When zoomed, the cursor (especially the thick band cursor of bar charts) can spill over the
   * plot edges, so clip it to the plotting area - the same clip the graphical items already use.
   */
  const clipPathId = useClipPathId();
  const isZoomed = useAppSelector(selectIsZoomed);

  // recharts portals the cursor of a BarChart (its band rectangle) below the bars, and every other cursor
  // above the series, unless the caller provides an explicit zIndex (Cursor.tsx:116-139). It depends on the
  // chart only, not on where the cursor is.
  const preferredZIndex = (): number =>
    props.chartName === "BarChart" ? DefaultZIndexes.cursorRectangle : DefaultZIndexes.cursorLine;

  const customCursorProps = (): CustomCursorProps => {
    const shape = cursorShape();
    const common = {
      ...(theme() == null ? legacyCursorStyle : {}),
      ...props.offset,
      pointerEvents: "none" as const,
      class: cls(),
      payload: props.payload,
      payloadIndex: props.index,
    };
    switch (shape?.kind) {
      case "rect":
        return { ...common, ...shape.rect };
      case "curve":
        return { ...common, points: shape.points };
      case "cross":
        return { ...common, ...shape.coordinate };
      case "sector": {
        const { cx, cy, startAngle, endAngle, radius } = shape;
        return {
          ...common,
          cx,
          cy,
          startAngle,
          endAngle,
          innerRadius: radius,
          outerRadius: radius,
        };
      }
      default:
        return common;
    }
  };
  const customCursor = () => (typeof props.cursor === "function" ? props.cursor : undefined);

  const cursorElement = (): JSX.Element => (
    <Show when={customCursor()} fallback={defaultCursor()}>
      {(component) => <Dynamic component={component()} {...customCursorProps()} />}
    </Show>
  );

  const kind = createMemo(() => cursorShape()?.kind);
  const defaultCursor = (): JSX.Element => (
    <Show when={kind()} keyed>
      {(k) => {
        switch (k) {
          case "rect":
            return (
              shapes.Rectangle && (
                <shapes.Rectangle {...baseProps()} {...rect()} {...ownProps()} class={cls()} />
              )
            );
          case "curve":
            return (
              shapes.Curve && (
                <shapes.Curve
                  {...baseProps()}
                  points={curvePoints() ?? []}
                  {...ownProps()}
                  class={cls()}
                />
              )
            );
          case "cross":
            return (
              shapes.Cross && (
                <shapes.Cross
                  {...baseProps()}
                  x={cross()?.x}
                  y={cross()?.y}
                  {...ownProps()}
                  class={cls()}
                />
              )
            );
          case "sector":
            return (
              shapes.Sector && (
                <shapes.Sector
                  {...baseProps()}
                  cx={sector()?.cx}
                  cy={sector()?.cy}
                  startAngle={sector()?.startAngle}
                  endAngle={sector()?.endAngle}
                  innerRadius={sector()?.radius}
                  outerRadius={sector()?.radius}
                  {...ownProps()}
                  class={cls()}
                />
              )
            );
        }
      }}
    </Show>
  );
  return (
    <Show when={kind()}>
      <ZIndexLayer zIndex={props.zIndex ?? preferredZIndex()}>
        <Show when={isZoomed() ? clipPathId : undefined} fallback={cursorElement()}>
          {(id) => <g clip-path={`url(#${id()})`}>{cursorElement()}</g>}
        </Show>
      </ZIndexLayer>
    </Show>
  );
}

export const Cursor = (props: CursorProps): JSX.Element => connectCursor(props, allShapes);

export function TooltipCursor(props: CursorProps): JSX.Element {
  const store = useAppStore();
  // Chart options are fixed for the lifetime of the chart.
  const shapes = untrack(() => ({ ...store?.state.options.cursorShapes }));
  return connectCursor(props, shapes);
}

function connectCursor(props: CursorProps, shapes: CursorShapes): JSX.Element {
  const Connected = (resolved: CursorConnectedProps) => renderCursor(resolved, shapes);
  const tooltipAxisBandSize = useTooltipAxisBandSize();
  const offset = useOffsetInternal();
  const layout = useChartLayout();
  const chartName = useAppSelector(selectChartName);

  // Resolve the context-derived props into one bundle; null until all are ready,
  // so the keyed <Show> hands CursorInternal fully-typed (non-null) values.
  const resolved = createMemo(() => {
    const band = tooltipAxisBandSize();
    const off = offset();
    const lay = layout();
    const name = chartName();
    if (band == null || off == null || lay == null || name == null) {
      return null;
    }
    return { band, off, lay, name };
  });

  return (
    <Show when={resolved()}>
      {(r) => (
        <Connected
          cursor={props.cursor}
          tooltipEventType={props.tooltipEventType}
          coordinate={props.coordinate}
          payload={props.payload}
          index={props.index}
          zIndex={props.zIndex}
          offset={r().off}
          layout={r().lay}
          tooltipAxisBandSize={r().band}
          chartName={r().name}
        />
      )}
    </Show>
  );
}
