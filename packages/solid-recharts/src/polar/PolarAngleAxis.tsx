// Ported from recharts 3.11.3 src/polar/PolarAngleAxis.tsx.
//
// Solid deviations: registration goes through `registerInStore`; a custom `tick` is a function, not an element.
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import { createMemo, createProjection, For, Show } from "solid-js";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import type { JSX } from "@solidjs/web";
import { pickSvgProps } from "../util/pickSvgProps";
import {
  type CamelSvgProps,
  svgPropertiesNoEvents,
  svgPropertiesNoEventsFromUnknownKeepCase,
} from "../util/svgPropertiesNoEvents";
import type { Styles1D } from "../theme/RechartsTheme";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import { useAppSelector, useAppStore } from "../state/hooks";
import { Layer } from "../container/Layer";
import { Dot, type DotProps } from "../shape/Dot";
import { Polygon, type PolygonProps } from "../shape/Polygon";
import { Text, TextAnchor, type Props as TextProps, TextVerticalAnchor } from "../component/Text";
import {
  AxisDomain,
  AxisDomainTypeInput,
  AxisTick,
  CartesianTickSettings,
  Coordinate,
  DataKey,
  ScaleType,
  TickItem,
  TickProp,
} from "../util/types";
import { NiceTicksAlgorithm } from "../state/cartesianAxisSlice";
import { AngleAxisSettings } from "../state/polarAxisSlice";
import { degreeToRadian, polarToCartesian } from "../util/PolarUtils";
import { isNumOrStr } from "../util/DataUtils";
import { reuseEqualItems, shallowEqual } from "../util/ShallowEqual";
import {
  selectPolarAngleAxisTicks,
  selectPolarAxisScale,
} from "../state/selectors/polarScaleSelectors";
import { selectPolarViewBox } from "../state/selectors/polarAxisSelectors";
import { useIsPanorama } from "../context/PanoramaContext";
import { usePolarChartLayout } from "../context/chartLayoutContext";
import { getAxisTypeBasedOnLayout } from "../util/getAxisTypeBasedOnLayout";
import { CustomScaleDefinition } from "../util/scale/CustomScaleDefinition";
import { registerInStore } from "../state/registerInStore";
import { getClassFromUnknown } from "../util/getClassFromUnknown";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";

const eps = 1e-5;
const COS_45 = Math.cos(degreeToRadian(45));

// SVG presentation props that the axis passes to its lines and tick texts, minus the ones it redeclares below.
export type PolarAxisSvgAttributes = Omit<
  CamelSvgProps<JSX.TextSVGAttributes<SVGTextElement>>,
  | `on${string}`
  | "angle"
  | "children"
  | "class"
  | "id"
  | "name"
  | "orientation"
  | "radius"
  | "ref"
  | "scale"
  | "style"
  | "type"
  | keyof Styles1D
>;

/** The props of a polar axis that its lines and tick texts inherit, in camelCase. */
export function pickPolarAxisSvgProps(props: object): Record<string, unknown> {
  const {
    type: _type,
    scale: _scale,
    orientation: _orientation,
    name: _name,
    angle: _angle,
    radius: _radius,
    ...svgProps
  } = pickSvgProps(props);
  return svgProps;
}

/** The object form of `axisLine`/`tickLine`: presentation props only (`class`
 * and geometry are omitted — the axis owns class and computes geometry;
 * recharts merges the same way). Typed as the intersection of the shapes the
 * object is spread into (Polygon for polygon axis lines, Dot for circle ones),
 * so the JSX spreads type-check without assertions. */
export type PolarAxisLineObjectProps = Omit<PolygonProps, "class" | "children" | "ref" | "points"> &
  Omit<DotProps, "class" | "children" | "ref" | "cx" | "cy" | "r">;

export interface PolarAngleAxisProps<DataPointType = unknown, DataValueType = unknown>
  extends PolarAxisSvgAttributes, Styles1D, PolarAngleAxisTickEvents {
  angleAxisId?: string | number;
  /** HTML id attribute for the axis layer. */
  id?: string;
  type?: AxisDomainTypeInput;
  dataKey?: DataKey<DataPointType, DataValueType>;
  domain?: AxisDomain;
  allowDuplicatedCategory?: boolean;
  allowDataOverflow?: boolean;
  includeHidden?: boolean;
  scale?:
    | ScaleType
    | CustomScaleDefinition
    | CustomScaleDefinition<string>
    | CustomScaleDefinition<number>
    | CustomScaleDefinition<Date>;
  // DEVIATION: recharts types this `ReadonlyArray<TickItem>` but the axis-settings
  // store wants `AxisTick` (recharts bridges with a @ts-expect-error). We align to
  // `AxisTick` to stay assertion-free.
  ticks?: ReadonlyArray<AxisTick>;
  /**
   * Tick labels: boolean toggles the default `<Text>`; a function is called per
   * tick with {@link PolarAngleTickContentProps} (recharts' renderTickItem props).
   * ELEMENT form is unsupported (Solid cannot clone-and-inject computed props).
   * An object supplies props of the tick `<Text>`; its `class` goes on each tick group.
   */
  tick?: CartesianTickSettings | TickProp<PolarAngleTickContentProps>;
  tickCount?: number;
  tickFormatter?: (value: unknown, index: number) => string;
  /** Tick lines: boolean toggles them; an object supplies extra presentation
   * props merged onto each tick `<line>` (recharts SVGProps form). */
  tickLine?: boolean | PolarAxisLineObjectProps;
  tickSize?: number;
  /** The axis line: boolean toggles it; an object supplies extra presentation
   * props merged onto the Polygon/Dot shape (recharts SVGProps form). */
  axisLine?: boolean | PolarAxisLineObjectProps;
  axisLineType?: "polygon" | "circle";
  orientation?: "inner" | "outer";
  reversed?: boolean;
  allowDecimals?: boolean;
  name?: string;
  /** Styles of the axis line, the tick lines and the tick texts. */
  style?: JSX.CSSProperties;
  hide?: boolean;
  niceTicks?: NiceTicksAlgorithm;
  /** Z-index layering (reference default: DefaultZIndexes.axis). */
  zIndex?: number;
  class?: string;
}

export const polarAngleAxisDefaultProps = {
  allowDecimals: false,
  angleAxisId: 0,
  axisLine: true,
  axisLineType: "polygon",
  hide: false,
  niceTicks: "auto",
  orientation: "outer",
  reversed: false,
  scale: "auto",
  tick: true,
  tickLine: true,
  tickSize: 8,
  type: "auto",
} as const satisfies Partial<PolarAngleAxisProps>;

/** Endpoints of a tick line: (x1,y1) at the axis, (x2,y2) at the label. */
const getTickLineCoord = (
  data: TickItem,
  cx: number,
  cy: number,
  radius: number,
  orientation: "inner" | "outer",
  tickSize: number,
): { x1: number; y1: number; x2: number; y2: number } => {
  const tickLineSize = tickSize || 8;
  const p1 = polarToCartesian(cx, cy, radius, data.coordinate);
  const p2 = polarToCartesian(
    cx,
    cy,
    radius + (orientation === "inner" ? -1 : 1) * tickLineSize,
    data.coordinate,
  );
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
};

const getTickTextAnchor = (data: TickItem, orientation: "inner" | "outer"): TextAnchor => {
  const cos = Math.cos(degreeToRadian(-data.coordinate));
  if (cos > eps) {
    return orientation === "outer" ? "start" : "end";
  }
  if (cos < -eps) {
    return orientation === "outer" ? "end" : "start";
  }
  return "middle";
};

const getTickTextVerticalAnchor = (data: TickItem): TextVerticalAnchor => {
  const cos = Math.cos(degreeToRadian(-data.coordinate));
  const sin = Math.sin(degreeToRadian(-data.coordinate));
  if (Math.abs(cos) <= COS_45) {
    return sin > 0 ? "start" : "end";
  }
  return "middle";
};

/**
 * The props a PolarAngleAxis passes to a function-form `tick` renderer, matching
 * the object recharts' renderTickItem builds (axis svg props + anchors + geometry).
 */
export interface PolarAngleTickContentProps {
  x: number;
  y: number;
  cx: number;
  cy: number;
  radius: number;
  index: number;
  payload: TickItem;
  textAnchor: TextAnchor;
  verticalAnchor: TextVerticalAnchor;
  orientation: "inner" | "outer";
  /** Tick rotation angle: recharts' default `angle` of the axis, 0. */
  angle: number;
  stroke: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeDasharray?: string | number;
  style?: JSX.CSSProperties;
  fill: string | undefined;
}

/** The handlers of the ticks, called with `(tickItem, index, event)`. */
export type PolarAngleAxisTickEvents = ItemEventHandlers<TickItem>;

/**
 * A tick of the axis, with everything its row draws. recharts builds these in one map over the ticks
 * (`Ticks`, PolarAngleAxis.tsx:421-470); so does the port, in one memo, and each row reads only its own.
 */
interface AngleTickRow {
  entry: TickItem;
  index: number;
  class: JSX.ClassValue;
  /** The tick handlers, called with this tick and its index. */
  events: Record<string, (event: Event) => void>;
  /** The attributes of the tick line, or undefined without one. */
  line: Record<string, unknown> | undefined;
  tick: TickProp<PolarAngleTickContentProps>;
  /** recharts' `tickProps`: what a function-form `tick` gets, and the default `<Text>` draws. */
  tickProps: PolarAngleTickContentProps;
  /** The props of an object-form `tick`, kept in camelCase for `<Text>`. */
  customTickProps: Record<string, unknown> | null;
  value: string | number;
}

const sameKeys = (a: object, b: object): boolean => shallowEqual(Object.keys(a), Object.keys(b));

/** A row equal to the one before draws the same: it is kept, so the tick is not updated (F7). */
const sameAngleTick = (a: AngleTickRow, b: AngleTickRow): boolean =>
  a.entry === b.entry &&
  a.index === b.index &&
  a.value === b.value &&
  a.tick === b.tick &&
  shallowEqual(a.class, b.class) &&
  sameKeys(a.events, b.events) &&
  shallowEqual(a.line, b.line) &&
  shallowEqual(a.tickProps, b.tickProps) &&
  shallowEqual(a.customTickProps, b.customTickProps);

const AngleAxisTick = (props: { row: AngleTickRow }): JSX.Element => (
  // Not a Layer: which handlers there are can change, and a component cannot spread a signal.
  <g class={props.row.class} {...props.row.events}>
    <Show when={props.row.line}>
      {(line) => <line class="recharts-polar-angle-axis-tick-line" {...line()} />}
    </Show>
    {/* Function-form tick: called with recharts' tick props. Ternary (not <Show>) so the constant
        branch doesn't trip STRICT_READ. ELEMENT-form is unsupported (Solid can't clone-and-inject
        computed props into an evaluated node): use the function form instead. */}
    {typeof props.row.tick === "function" ? (
      props.row.tick(props.row.tickProps)
    ) : props.row.tick === false ? null : (
      <AngleAxisTickText row={props.row} />
    )}
  </g>
);

/** What the default tick `<Text>` gets: recharts' `<Text {...tickProps}>`, where `tickProps` holds `customTickProps` (PolarAngleAxis.tsx:417, 437-450). */
const getTickTextProps = (row: AngleTickRow): TextProps => ({
  ...row.tickProps,
  ...row.customTickProps,
  class: "recharts-polar-angle-axis-tick-value",
  x: row.tickProps.x,
  y: row.tickProps.y,
  children: row.value,
});

const AngleAxisTickText = (props: { row: AngleTickRow }): JSX.Element => {
  // A new row comes with each render, as recharts renders a new `<Text>`. The projection keeps one property per
  // prop of the Text, so a resize, which moves the tick, updates the position and not the words or the style.
  const text = createProjection<TextProps>(() => getTickTextProps(props.row), {});
  return <Text {...text} />;
};

export function PolarAngleAxis<DataPointType = unknown, DataValueType = unknown>(
  props: PolarAngleAxisProps<DataPointType, DataValueType>,
): JSX.Element {
  const store = useAppStore();
  const layout = usePolarChartLayout();
  const merged = resolveDefaultProps(props, polarAngleAxisDefaultProps);
  const isPanorama = useIsPanorama();
  // The theme gives defaults to the axis line, the tick lines and the tick texts.
  const propsWithTheme = useBackwardsCompatibleTheme<Styles1D>(
    (theme) => theme.axis,
    () => props,
    undefined,
  );
  const axisProps = createMemo(() => pickPolarAxisSvgProps(propsWithTheme()));

  if (store != null) {
    registerInStore<AngleAxisSettings>(
      (): AngleAxisSettings | undefined => {
        const evaluatedType = getAxisTypeBasedOnLayout(layout(), "angleAxis", merged.type);
        if (evaluatedType == null) {
          return undefined;
        }
        return {
          id: merged.angleAxisId,
          scale: merged.scale,
          type: evaluatedType,
          dataKey: merged.dataKey,
          unit: undefined,
          name: merged.name,
          // Ignored on purpose: axis calc behaves as if false (recharts note).
          allowDuplicatedCategory: false,
          allowDataOverflow: false,
          reversed: merged.reversed,
          includeHidden: false,
          domain: merged.domain,
          allowDecimals: merged.allowDecimals,
          tickCount: merged.tickCount,
          ticks: merged.ticks,
          // DEVIATION: the settings slice shares the cartesian tick renderer type,
          // so a polar function-form renderer is recorded as `true` (presence only —
          // the renderer itself stays local to this component's render; no selector
          // reads the function back out of the store).
          tick: typeof merged.tick === "function" ? true : merged.tick,
          niceTicks: merged.niceTicks,
        };
      },
      {
        // addAngleAxis overwrites by id, so it doubles as replace-on-change.
        add: (next) => store.actions.polarAxis.addAngleAxis(next),
        replace: (_prev, next) => store.actions.polarAxis.addAngleAxis(next),
        remove: (prev) => store.actions.polarAxis.removeAngleAxis(prev),
      },
    );
  }

  const viewBox = useAppSelector(selectPolarViewBox);
  const scale = useAppSelector((state) =>
    selectPolarAxisScale(state, "angleAxis", merged.angleAxisId),
  );
  const selectedTicks = useAppSelector((state) =>
    selectPolarAngleAxisTicks(state, "angleAxis", merged.angleAxisId, isPanorama),
  );
  // The ticks are built anew on each data change. A tick equal to the one at the same position before is kept,
  // so the ticks that did not change are not updated (F7).
  const ticks = createMemo<ReadonlyArray<TickItem> | undefined>((previous) => {
    const next = selectedTicks();
    return next == null ? undefined : reuseEqualItems(previous, next, shallowEqual);
  });

  // The geometry the axis is drawn at, or null when it is not drawn. It does not hold the ticks and keeps its
  // value while the centre and radius stay the same, so a data change does not move every tick (F7).
  const renderData = createMemo(
    (): { cx: number; cy: number; radius: number } | null => {
      const vb = viewBox();
      const t = ticks();
      // recharts does not read `hide` here: a hidden polar axis is still drawn
      // (PolarAngleAxis.tsx:476, PolarRadiusAxis.tsx:397-418).
      if (vb == null || scale() == null || t == null || t.length === 0) {
        return null;
      }
      return { cx: vb.cx, cy: vb.cy, radius: vb.outerRadius };
    },
    { equals: shallowEqual },
  );
  // recharts spreads `svgPropertiesNoEvents(props)` on the axis line, the tick lines and the tick texts, and
  // its props hold the view box and the defaults: `angle` 0, `cx`, `cy`, `orientation` and `radius` reach the
  // DOM too (PolarAngleAxis.tsx:379-397, 421-431, 485-491).
  const axisAttributes = createMemo<Record<string, unknown>>(
    () => {
      const rd = renderData();
      return {
        ...axisProps(),
        angle: 0,
        cx: rd?.cx,
        cy: rd?.cy,
        orientation: merged.orientation,
        radius: rd?.radius,
      };
    },
    { equals: shallowEqual },
  );
  const tickRows = createMemo<ReadonlyArray<AngleTickRow>>(
    (previous) => {
      const rd = renderData();
      const entries = ticks();
      if (rd == null || entries == null) {
        return [];
      }
      const attributes = axisAttributes();
      const orientation = merged.orientation;
      const tickSize = merged.tickSize;
      const tick = merged.tick;
      const tickLine = merged.tickLine;
      const tickFormatter = merged.tickFormatter;
      const stroke = propsWithTheme().stroke;
      const groupClass = [
        "recharts-layer recharts-polar-angle-axis-tick",
        getClassFromUnknown(tick),
      ];
      const customTickProps = svgPropertiesNoEventsFromUnknownKeepCase(tick);
      // Object-form tickLine: extra presentation props merged AFTER the defaults but BEFORE the coords
      // (recharts' tickLineProps order: the object can restyle, not reposition).
      const lineAttributes = tickLine
        ? {
            ...svgPropertiesNoEvents(attributes),
            fill: "none",
            ...(typeof tickLine === "object" ? svgPropertiesNoEvents({ ...tickLine }) : {}),
          }
        : undefined;
      const rows = entries.map((entry, index): AngleTickRow => {
        const coord = getTickLineCoord(entry, rd.cx, rd.cy, rd.radius, orientation, tickSize);
        const value = tickFormatter
          ? tickFormatter(entry.value, index)
          : isNumOrStr(entry.value)
            ? entry.value
            : String(entry.value);
        return {
          entry,
          index,
          class: groupClass,
          events: adaptEventsOfChild(
            props,
            () => entry,
            () => index,
            [],
          ),
          line: lineAttributes == null ? undefined : { ...lineAttributes, ...coord },
          tick,
          tickProps: {
            ...attributes,
            // The values `attributes` holds, typed.
            angle: 0,
            cx: rd.cx,
            cy: rd.cy,
            orientation,
            radius: rd.radius,
            textAnchor: getTickTextAnchor(entry, orientation),
            verticalAnchor: getTickTextVerticalAnchor(entry),
            stroke: "none",
            fill: stroke,
            index,
            payload: entry,
            x: coord.x2,
            y: coord.y2,
          },
          customTickProps,
          value,
        };
      });
      return reuseEqualItems(previous, rows, sameAngleTick);
      // Lazy: the rows (and the `tickFormatter` calls) are computed when the ticks render, as recharts calls the
      // formatter in its render, not for the store states the chart goes through while it registers its items.
    },
    { lazy: true },
  );

  const axisClass = (): string =>
    ["recharts-polar-angle-axis", "angleAxis", merged.class]
      .filter((c): c is string => Boolean(c))
      .join(" ");

  const axisLinePoints = (rd: { cx: number; cy: number; radius: number }): Coordinate[] =>
    (ticks() ?? []).map((entry) => polarToCartesian(rd.cx, rd.cy, rd.radius, entry.coordinate));

  return (
    <Show when={renderData()}>
      {(rd) => (
        // ZIndexLayer INSIDE the gate <Show> (a Portal must not get a reactive
        // Show child — see Bar). Reference default = DefaultZIndexes.axis.
        <ZIndexLayer zIndex={merged.zIndex ?? DefaultZIndexes.axis}>
          <Layer class={axisClass()}>
            <Show when={merged.axisLine}>
              {/* Object-form axisLine: extra presentation props (camelCase — the
                shape components kebab them) merged AFTER the defaults but
                BEFORE the geometry (reference axisLineProps order). */}
              <Show
                when={merged.axisLineType === "circle"}
                fallback={
                  <Polygon
                    class="recharts-polar-angle-axis-line"
                    {...axisAttributes()}
                    fill="none"
                    {...(typeof merged.axisLine === "object" && merged.axisLine != null
                      ? merged.axisLine
                      : {})}
                    points={axisLinePoints(rd())}
                  />
                }
              >
                <Dot
                  class="recharts-polar-angle-axis-line"
                  {...axisAttributes()}
                  fill="none"
                  {...(typeof merged.axisLine === "object" && merged.axisLine != null
                    ? merged.axisLine
                    : {})}
                  cx={rd().cx}
                  cy={rd().cy}
                  r={rd().radius}
                />
              </Show>
            </Show>
            <Layer class="recharts-polar-angle-axis-ticks">
              {/* Keyed by coordinate, as recharts keys the ticks (`tick-${entry.coordinate}`). */}
              <For each={tickRows()} keyed={(row) => row.entry.coordinate}>
                {(row) => <AngleAxisTick row={row()} />}
              </For>
            </Layer>
          </Layer>
        </ZIndexLayer>
      )}
    </Show>
  );
}
