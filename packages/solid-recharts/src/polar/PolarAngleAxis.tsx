// Ported from recharts 3.11.3 src/polar/PolarAngleAxis.tsx.
//
// Solid deviations: registration goes through `registerInStore`; a custom `tick` is a function, not an element.
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import { createMemo, For, Show } from "solid-js";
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
import { Text, TextAnchor, TextVerticalAnchor } from "../component/Text";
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
  /** Tick rotation angle; the port does not expose the axis `angle` prop, so 0. */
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

interface AngleTickProps {
  /** The axis props that hold the event handlers of the ticks. */
  events: object;
  entry: TickItem;
  index: number;
  cx: number;
  cy: number;
  radius: number;
  orientation: "inner" | "outer";
  tickSize: number;
  tickLine: boolean | PolarAxisLineObjectProps;
  tick: TickProp<PolarAngleTickContentProps>;
  /** SVG props of the axis, theme included, in camelCase. */
  axisProps: Record<string, unknown>;
  stroke: string | undefined;
  tickFormatter: ((value: unknown, index: number) => string) | undefined;
}

// Extracted child so every `props.*` read happens inside a tracking scope (JSX);
// a derived-prop computation in a <For> callback body would fire STRICT_READ_UNTRACKED.
const AngleAxisTick = (props: AngleTickProps): JSX.Element => {
  const lineCoord = (): { x1: number; y1: number; x2: number; y2: number } =>
    getTickLineCoord(
      props.entry,
      props.cx,
      props.cy,
      props.radius,
      props.orientation,
      props.tickSize,
    );
  const value = (): string | number => {
    if (props.tickFormatter) {
      return props.tickFormatter(props.entry.value, props.index);
    }
    return isNumOrStr(props.entry.value) ? props.entry.value : String(props.entry.value);
  };
  // The props recharts' renderTickItem hands to a function-form `tick`.
  const tickContentProps = (): PolarAngleTickContentProps => ({
    ...props.axisProps,
    x: lineCoord().x2,
    y: lineCoord().y2,
    cx: props.cx,
    cy: props.cy,
    radius: props.radius,
    index: props.index,
    payload: props.entry,
    textAnchor: getTickTextAnchor(props.entry, props.orientation),
    verticalAnchor: getTickTextVerticalAnchor(props.entry),
    orientation: props.orientation,
    angle: 0,
    stroke: "none",
    fill: props.stroke,
  });
  const events = createMemo(() =>
    adaptEventsOfChild(
      props.events,
      () => props.entry,
      () => props.index,
      [],
    ),
  );
  return (
    // Not a Layer: which handlers there are can change, and a component cannot spread a signal.
    <g
      class={["recharts-layer recharts-polar-angle-axis-tick", getClassFromUnknown(props.tick)]}
      {...events()}
    >
      <Show when={props.tickLine}>
        {/* Object-form tickLine: extra presentation props merged AFTER the
            defaults but BEFORE the coords (reference tickLineProps order —
            the object can restyle, not reposition). Kebab via the canonical
            helper since this is an intrinsic <line>. */}
        <line
          class="recharts-polar-angle-axis-tick-line"
          {...svgPropertiesNoEvents(props.axisProps)}
          fill="none"
          {...(typeof props.tickLine === "object" && props.tickLine != null
            ? svgPropertiesNoEvents({ ...props.tickLine })
            : {})}
          x1={lineCoord().x1}
          y1={lineCoord().y1}
          x2={lineCoord().x2}
          y2={lineCoord().y2}
        />
      </Show>
      {/* Function-form tick: call with recharts' tick-content props. Ternary (not
        <Show>) so the constant branch doesn't trip STRICT_READ. ELEMENT-form is
        unsupported (Solid can't clone-and-inject computed props into an evaluated
        node) — use the function form instead. */}
      {typeof props.tick === "function" ? (
        props.tick(tickContentProps())
      ) : props.tick === false ? null : (
        <Text
          {...props.axisProps}
          stroke="none"
          fill={props.stroke}
          textAnchor={getTickTextAnchor(props.entry, props.orientation)}
          verticalAnchor={getTickTextVerticalAnchor(props.entry)}
          {...svgPropertiesNoEventsFromUnknownKeepCase(props.tick)}
          class="recharts-polar-angle-axis-tick-value"
          x={lineCoord().x2}
          y={lineCoord().y2}
        >
          {value()}
        </Text>
      )}
    </g>
  );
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
  const drawnTicks = (): ReadonlyArray<TickItem> => ticks() ?? [];

  const axisClass = (): string =>
    ["recharts-polar-angle-axis", "angleAxis", merged.class]
      .filter((c): c is string => Boolean(c))
      .join(" ");

  const axisLinePoints = (rd: { cx: number; cy: number; radius: number }): Coordinate[] =>
    drawnTicks().map((entry) => polarToCartesian(rd.cx, rd.cy, rd.radius, entry.coordinate));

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
                    {...axisProps()}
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
                  {...axisProps()}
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
              <For each={drawnTicks()} keyed={false}>
                {(entry, i) => (
                  <AngleAxisTick
                    entry={entry()}
                    index={i}
                    cx={rd().cx}
                    cy={rd().cy}
                    radius={rd().radius}
                    orientation={merged.orientation}
                    tickSize={merged.tickSize}
                    tickLine={merged.tickLine}
                    tick={merged.tick}
                    axisProps={axisProps()}
                    stroke={propsWithTheme().stroke}
                    tickFormatter={merged.tickFormatter}
                    events={props}
                  />
                )}
              </For>
            </Layer>
          </Layer>
        </ZIndexLayer>
      )}
    </Show>
  );
}
