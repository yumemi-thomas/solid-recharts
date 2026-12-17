// Ported from recharts 3.11.3 src/cartesian/XAxis.tsx.
//
// BOTH HALVES of the reference XAxis are ported: `SetXAxisSettings` (pushes axis
// config into the cartesianAxis slice, so graphical items like <Line> get a scale)
// and the `XAxisImpl` visual (the `<CartesianAxis>` render at the bottom of this
// file — ticks + labels + axis line).
//
// Solid deviations: `useAppDispatch` + `useLayoutEffect`/`prevSettingsRef` →
// `useAppStore()` + a single `createEffect((compute) => settings, (apply) => add/replace)`
// plus `onCleanup` for removal. Defaults are resolved field-by-field to match
// recharts' `resolveDefaultProps`: explicit `undefined` falls back to defaults.
import { type ItemEventHandlers } from "../util/adaptEventsOfChild";
import { shallowEqual, shallowEqualItems } from "../util/ShallowEqual";
import { createEffect, createMemo, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import {
  type AxisId,
  NiceTicksAlgorithm,
  XAxisOrientation,
  XAxisPadding,
  XAxisSettings,
} from "../state/cartesianAxisSlice";
import {
  implicitXAxis,
  selectTicksOfAxis,
  selectRenderedTicksOfAxis,
  selectXAxisPosition,
  selectXAxisSettingsNoDefaults,
  selectXAxisSize,
} from "../state/selectors/axisSelectors";
import { type AxisSvgProps, CartesianAxis, type CartesianAxisProps } from "./CartesianAxis";
import { isLabelContentAFunction, type ImplicitLabelType } from "../component/Label";
import { useIsPanorama } from "../context/PanoramaContext";
import { useCartesianChartLayout } from "../context/chartLayoutContext";
import { selectAxisViewBox } from "../state/selectors/selectChartOffsetInternal";
import { getAxisTypeBasedOnLayout } from "../util/getAxisTypeBasedOnLayout";
import {
  AxisDomain,
  AxisDomainTypeInput,
  AxisInterval,
  AxisTick,
  DataKey,
  ScaleType,
  type CartesianTickContentProps,
  type CartesianTickSettings,
  type CartesianTickItem,
  type Size,
  TickFormatter,
  TickProp,
} from "../util/types";
import { CustomScaleDefinition } from "../util/scale/CustomScaleDefinition";
import { DEFAULT_X_AXIS_HEIGHT } from "../util/Constants";
import { registerInStore } from "../state/registerInStore";
import { getCalculatedXAxisHeight } from "../util/XAxisUtils";
import { createAxisElementRef, labelsToMeasure, mountedElement, readLabel } from "./axisLabelRef";

export interface XAxisProps<DataPointType = unknown, DataValueType = unknown>
  extends
    Omit<AxisSvgProps, "height" | "orientation" | "scale" | "type">,
    ItemEventHandlers<CartesianTickItem> {
  xAxisId?: string | number;
  type?: AxisDomainTypeInput;
  dataKey?: DataKey<DataPointType, DataValueType>;
  domain?: AxisDomain;
  scale?:
    | ScaleType
    | CustomScaleDefinition
    | CustomScaleDefinition<string>
    | CustomScaleDefinition<number>
    | CustomScaleDefinition<Date>;
  ticks?: ReadonlyArray<AxisTick>;
  tick?: CartesianTickSettings | TickProp<CartesianTickContentProps>;
  tickCount?: number;
  tickFormatter?: TickFormatter;
  padding?: XAxisPadding;
  height?: number | "auto";
  orientation?: XAxisOrientation;
  mirror?: boolean;
  minTickGap?: number;
  interval?: AxisInterval;
  angle?: number;
  hide?: boolean;
  includeHidden?: boolean;
  reversed?: boolean;
  allowDataOverflow?: boolean;
  allowDecimals?: boolean;
  allowDuplicatedCategory?: boolean;
  name?: string;
  unit?: string;
  /** Extra CSS class(es) for the axis layer (recharts: `className`). */
  class?: string;
  /** Color of the axis line, the tick lines and the tick labels. */
  stroke?: string;
  /** Toggle/style the axis line. boolean or SVG props object. @defaultValue true */
  axisLine?: CartesianAxisProps["axisLine"];
  /** Toggle/style the tick lines. boolean or SVG props object. @defaultValue true */
  tickLine?: CartesianAxisProps["tickLine"];
  /** Length of the tick line. @defaultValue 6 */
  tickSize?: number;
  /** Gap between the tick line and the tick text. @defaultValue 2 */
  tickMargin?: number;
  /** @defaultValue 500 */
  zIndex?: number;
  niceTicks?: NiceTicksAlgorithm;
  /** Axis title — string/number/object/function/`true`, or a `<Label>` child. */
  label?: ImplicitLabelType;
  children?: JSX.Element;
}

export const xAxisDefaultProps = {
  allowDataOverflow: implicitXAxis.allowDataOverflow,
  allowDecimals: implicitXAxis.allowDecimals,
  allowDuplicatedCategory: implicitXAxis.allowDuplicatedCategory,
  angle: implicitXAxis.angle,
  height: implicitXAxis.height,
  hide: false,
  includeHidden: implicitXAxis.includeHidden,
  interval: implicitXAxis.interval,
  minTickGap: implicitXAxis.minTickGap,
  mirror: implicitXAxis.mirror,
  orientation: implicitXAxis.orientation,
  padding: implicitXAxis.padding,
  reversed: implicitXAxis.reversed,
  scale: implicitXAxis.scale,
  tick: implicitXAxis.tick,
  tickCount: implicitXAxis.tickCount,
  type: implicitXAxis.type,
  niceTicks: implicitXAxis.niceTicks,
  xAxisId: 0,
} as const;

function withDefault<T>(value: T | undefined, defaultValue: T): T {
  return value === undefined ? defaultValue : value;
}

/**
 * Feeds the measured height of a `height="auto"` axis back into the store
 * (recharts: the `useLayoutEffect` in `XAxisImpl`, which early-returns for every other
 * height). It is a component of its own, mounted only for `height="auto"`, so the
 * common fixed-height axis carries no extra reactive node. The tick labels, the tick
 * size and margin and the axis `label` element all contribute to the height.
 */
function XAxisAutoHeight(props: {
  axisId: AxisId;
  ticks: ReadonlyArray<CartesianTickItem>;
  size: Size;
  tickLabels: SVGGElement | undefined;
  tickSize: number;
  tickMargin: number;
  label: ImplicitLabelType | undefined;
  labelElement: SVGTextElement | undefined;
}): JSX.Element {
  const store = useAppStore();
  const hasChartData = useAppSelector((state) => Boolean(state.chartData.chartData?.length));
  const renderedTicks = useAppSelector((state) =>
    selectRenderedTicksOfAxis(state, "xAxis", props.axisId),
  );
  createEffect(
    // Without data the axis is measured as 0 and hidden, so start again from the default size.
    () => (hasChartData() ? props.axisId : undefined),
    (id) => {
      if (id !== undefined) {
        store?.actions.cartesianAxis.updateXAxisHeight({ id, height: DEFAULT_X_AXIS_HEIGHT });
      }
    },
  );
  createEffect(
    () => ({
      ticks: props.ticks,
      renderedTickCount: renderedTicks()?.length,
      size: props.size,
      id: props.axisId,
      tickSize: props.tickSize,
      tickMargin: props.tickMargin,
      // Re-measure when the label is added, replaced or removed.
      label: readLabel(props.label),
      labelElement: props.labelElement,
      tickLabels: props.tickLabels,
    }),
    (inputs) => {
      const tickNodes = labelsToMeasure(inputs.renderedTickCount, inputs.tickLabels);
      if (tickNodes === undefined) {
        return;
      }
      const updatedHeight = getCalculatedXAxisHeight({
        ticks: tickNodes,
        label: inputs.label ? mountedElement(inputs.labelElement) : undefined,
        labelGapWithTick: 5,
        tickSize: inputs.tickSize,
        tickMargin: inputs.tickMargin,
      });
      if (Math.round(inputs.size.height) !== Math.round(updatedHeight)) {
        store?.actions.cartesianAxis.updateXAxisHeight({ id: inputs.id, height: updatedHeight });
      }
    },
  );
  return null;
}

export function XAxis<DataPointType = unknown, DataValueType = unknown>(
  props: XAxisProps<DataPointType, DataValueType>,
): JSX.Element {
  const store = useAppStore();
  const layout = useCartesianChartLayout();
  const xAxisId = createMemo(() => withDefault(props.xAxisId, xAxisDefaultProps.xAxisId));
  const hide = createMemo(() => withDefault(props.hide, xAxisDefaultProps.hide));
  const tick = createMemo(() => withDefault(props.tick, xAxisDefaultProps.tick));
  const tickFormatter = createMemo(() => props.tickFormatter);
  const orientation = createMemo(() =>
    withDefault(props.orientation, xAxisDefaultProps.orientation),
  );
  const unit = createMemo(() => props.unit);
  const mirror = createMemo(() => withDefault(props.mirror, xAxisDefaultProps.mirror));

  if (store != null) {
    registerInStore<XAxisSettings>(
      (): XAxisSettings | undefined => {
        const evaluatedType = getAxisTypeBasedOnLayout(
          layout(),
          "xAxis",
          withDefault(props.type, xAxisDefaultProps.type),
        );
        if (evaluatedType == null) {
          return undefined;
        }
        return {
          id: xAxisId(),
          scale: withDefault(props.scale, xAxisDefaultProps.scale),
          type: evaluatedType,
          dataKey: props.dataKey,
          unit: unit(),
          name: props.name,
          allowDuplicatedCategory: withDefault(
            props.allowDuplicatedCategory,
            xAxisDefaultProps.allowDuplicatedCategory,
          ),
          allowDataOverflow: withDefault(
            props.allowDataOverflow,
            xAxisDefaultProps.allowDataOverflow,
          ),
          reversed: withDefault(props.reversed, xAxisDefaultProps.reversed),
          includeHidden: withDefault(props.includeHidden, xAxisDefaultProps.includeHidden),
          domain: props.domain,
          allowDecimals: withDefault(props.allowDecimals, xAxisDefaultProps.allowDecimals),
          tickCount: withDefault(props.tickCount, xAxisDefaultProps.tickCount),
          ticks: props.ticks,
          tick: tick(),
          niceTicks: withDefault(props.niceTicks, xAxisDefaultProps.niceTicks),
          interval: withDefault(props.interval, xAxisDefaultProps.interval),
          mirror: mirror(),
          minTickGap: withDefault(props.minTickGap, xAxisDefaultProps.minTickGap),
          angle: withDefault(props.angle, xAxisDefaultProps.angle),
          hide: hide(),
          tickFormatter: tickFormatter(),
          padding: withDefault(props.padding, xAxisDefaultProps.padding),
          height: withDefault(props.height, xAxisDefaultProps.height),
          orientation: orientation(),
        };
      },
      {
        add: (next) => store.actions.cartesianAxis.addXAxis(next),
        replace: (prev, next) => store.actions.cartesianAxis.replaceXAxis({ prev, next }),
        remove: (prev) => store.actions.cartesianAxis.removeXAxis(prev),
      },
    );
  }

  const isPanorama = useIsPanorama();
  const dimensions = useAppSelector(
    (state) => ({
      viewBox: selectAxisViewBox(state),
      size: selectXAxisSize(state, xAxisId()),
    }),
    (a, b) => shallowEqual(a.viewBox, b.viewBox) && shallowEqual(a.size, b.size),
  );
  const ticks = useAppSelector((state) => selectTicksOfAxis(state, "xAxis", xAxisId(), isPanorama));
  // The store settings win over the props: when two axes share an ID, both draw what the chart uses.
  const settings = useAppSelector((state) => selectXAxisSettingsNoDefaults(state, xAxisId()));
  const axisRender = createMemo(
    () => {
      const p = store == null ? undefined : selectXAxisPosition(store.state, xAxisId());
      const s = dimensions()?.size;
      if (p == null || s == null || settings() == null) {
        return null;
      }
      return { position: p, size: s, ticks: ticks() ?? [] };
    },
    {
      // New data gives new tick objects, mostly with the same values: the axis keeps what it drew then.
      equals: (a, b) =>
        a === b ||
        (a != null &&
          b != null &&
          shallowEqual(a.position, b.position) &&
          shallowEqual(a.size, b.size) &&
          shallowEqualItems(a.ticks, b.ticks)),
    },
  );

  const tickLabels = createAxisElementRef<SVGGElement>();
  const axisLabel = createAxisElementRef<SVGTextElement>();
  const axisProps = omit(
    props,
    "children",
    "dataKey",
    "domain",
    "height",
    "scale",
    "ticks",
    "type",
  );

  return (
    <Show when={axisRender()}>
      {(ar) => (
        <>
          <CartesianAxis
            {...axisProps}
            axisType="xAxis"
            axisId={xAxisId()}
            layerRef={tickLabels.ref}
            labelRef={axisLabel.ref}
            x={ar().position.x}
            y={ar().position.y}
            width={ar().size.width}
            height={ar().size.height}
            viewBox={dimensions()?.viewBox}
            hide={settings()?.hide}
            name={settings()?.name}
            orientation={settings()?.orientation}
            ticks={ar().ticks}
            tick={settings()?.tick}
            tickFormatter={settings()?.tickFormatter}
            interval={settings()?.interval}
            minTickGap={settings()?.minTickGap}
            unit={settings()?.unit}
            mirror={settings()?.mirror}
            padding={settings()?.padding}
            angle={settings()?.angle}
          >
            {props.children}
          </CartesianAxis>
          <Show when={props.height === "auto" && !isLabelContentAFunction(props.label)}>
            <XAxisAutoHeight
              axisId={xAxisId()}
              ticks={ar().ticks}
              size={ar().size}
              tickLabels={tickLabels.element()}
              tickSize={props.tickSize ?? 6}
              tickMargin={props.tickMargin ?? 2}
              label={props.label}
              labelElement={axisLabel.element()}
            />
          </Show>
        </>
      )}
    </Show>
  );
}
