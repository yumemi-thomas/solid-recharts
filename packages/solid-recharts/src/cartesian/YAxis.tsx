// Ported from recharts 3.11.3 src/cartesian/YAxis.tsx.
//
// Registration + visual — see XAxis.tsx for the Solid deviations (registration
// via createEffect + defaults resolved like recharts' resolveDefaultProps); the
// visual `<CartesianAxis>` IS rendered at the bottom of this file.
import { type ItemEventHandlers } from "../util/adaptEventsOfChild";
import { shallowEqual, shallowEqualItems } from "../util/ShallowEqual";
import { createEffect, createMemo, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import {
  type AxisId,
  NiceTicksAlgorithm,
  YAxisOrientation,
  YAxisPadding,
  YAxisSettings,
  YAxisWidth,
} from "../state/cartesianAxisSlice";
import {
  implicitYAxis,
  selectTicksOfAxis,
  selectRenderedTicksOfAxis,
  selectYAxisPosition,
  selectYAxisSettingsNoDefaults,
  selectYAxisSize,
} from "../state/selectors/axisSelectors";
import { type AxisSvgProps, CartesianAxis, type CartesianAxisProps } from "./CartesianAxis";
import { getCalculatedYAxisWidth } from "../util/YAxisUtils";
import { createAxisElementRef, labelsToMeasure, mountedElement, readLabel } from "./axisLabelRef";
import { isLabelContentAFunction } from "../component/Label";
import type { ImplicitLabelType } from "../component/Label";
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
import { DEFAULT_Y_AXIS_WIDTH } from "../util/Constants";
import { registerInStore } from "../state/registerInStore";

export interface YAxisProps<DataPointType = unknown, DataValueType = unknown>
  extends
    Omit<AxisSvgProps, "width" | "orientation" | "scale" | "type">,
    ItemEventHandlers<CartesianTickItem> {
  yAxisId?: string | number;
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
  padding?: YAxisPadding;
  width?: YAxisWidth;
  orientation?: YAxisOrientation;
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

export const yAxisDefaultProps = {
  allowDataOverflow: implicitYAxis.allowDataOverflow,
  allowDecimals: implicitYAxis.allowDecimals,
  allowDuplicatedCategory: implicitYAxis.allowDuplicatedCategory,
  angle: implicitYAxis.angle,
  hide: false,
  includeHidden: implicitYAxis.includeHidden,
  interval: implicitYAxis.interval,
  minTickGap: implicitYAxis.minTickGap,
  mirror: implicitYAxis.mirror,
  orientation: implicitYAxis.orientation,
  padding: implicitYAxis.padding,
  reversed: implicitYAxis.reversed,
  scale: implicitYAxis.scale,
  tick: implicitYAxis.tick,
  tickCount: implicitYAxis.tickCount,
  type: implicitYAxis.type,
  niceTicks: implicitYAxis.niceTicks,
  width: implicitYAxis.width,
  yAxisId: 0,
} as const;

function withDefault<T>(value: T | undefined, defaultValue: T): T {
  return value === undefined ? defaultValue : value;
}

/**
 * Feeds the measured width of a `width="auto"` axis back into the store (recharts: the
 * `useLayoutEffect` in `YAxisImpl`, which early-returns for every other width).
 * Mirrors the two-arg `createEffect(compute, apply)` shape: the compute tracks the
 * reactive inputs (ticks, size, label), the apply measures the DOM and writes the store
 * (untracked, so it cannot re-trigger itself; the slice's `updateYAxisWidth` and the
 * `Math.round` equality also guard oscillation). A component of its own, mounted only
 * for `width="auto"`, so the common fixed-width axis carries no extra reactive node.
 * The tick labels, the tick size and margin and the axis `label` element all contribute.
 */
function YAxisAutoWidth(props: {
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
    selectRenderedTicksOfAxis(state, "yAxis", props.axisId),
  );
  createEffect(
    // Without data the axis is measured as 0 and hidden, so start again from the default size.
    () => (hasChartData() ? props.axisId : undefined),
    (id) => {
      if (id !== undefined) {
        store?.actions.cartesianAxis.updateYAxisWidth({ id, width: DEFAULT_Y_AXIS_WIDTH });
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
      const updatedYAxisWidth = getCalculatedYAxisWidth({
        ticks: tickNodes,
        label: inputs.label ? mountedElement(inputs.labelElement) : undefined,
        labelGapWithTick: 5,
        tickSize: inputs.tickSize,
        tickMargin: inputs.tickMargin,
      });
      if (Math.round(inputs.size.width) !== Math.round(updatedYAxisWidth)) {
        store?.actions.cartesianAxis.updateYAxisWidth({ id: inputs.id, width: updatedYAxisWidth });
      }
    },
  );
  return null;
}

export function YAxis<DataPointType = unknown, DataValueType = unknown>(
  props: YAxisProps<DataPointType, DataValueType>,
): JSX.Element {
  const store = useAppStore();
  const layout = useCartesianChartLayout();
  const yAxisId = createMemo(() => withDefault(props.yAxisId, yAxisDefaultProps.yAxisId));
  const hide = createMemo(() => withDefault(props.hide, yAxisDefaultProps.hide));
  const tick = createMemo(() => withDefault(props.tick, yAxisDefaultProps.tick));
  const tickFormatter = createMemo(() => props.tickFormatter);
  const orientation = createMemo(() =>
    withDefault(props.orientation, yAxisDefaultProps.orientation),
  );
  const unit = createMemo(() => props.unit);
  const mirror = createMemo(() => withDefault(props.mirror, yAxisDefaultProps.mirror));

  if (store != null) {
    registerInStore<YAxisSettings>(
      (): YAxisSettings | undefined => {
        const evaluatedType = getAxisTypeBasedOnLayout(
          layout(),
          "yAxis",
          withDefault(props.type, yAxisDefaultProps.type),
        );
        if (evaluatedType == null) {
          return undefined;
        }
        return {
          id: yAxisId(),
          scale: withDefault(props.scale, yAxisDefaultProps.scale),
          type: evaluatedType,
          dataKey: props.dataKey,
          unit: unit(),
          name: props.name,
          allowDuplicatedCategory: withDefault(
            props.allowDuplicatedCategory,
            yAxisDefaultProps.allowDuplicatedCategory,
          ),
          allowDataOverflow: withDefault(
            props.allowDataOverflow,
            yAxisDefaultProps.allowDataOverflow,
          ),
          reversed: withDefault(props.reversed, yAxisDefaultProps.reversed),
          includeHidden: withDefault(props.includeHidden, yAxisDefaultProps.includeHidden),
          domain: props.domain,
          allowDecimals: withDefault(props.allowDecimals, yAxisDefaultProps.allowDecimals),
          tickCount: withDefault(props.tickCount, yAxisDefaultProps.tickCount),
          ticks: props.ticks,
          tick: tick(),
          niceTicks: withDefault(props.niceTicks, yAxisDefaultProps.niceTicks),
          interval: withDefault(props.interval, yAxisDefaultProps.interval),
          mirror: mirror(),
          minTickGap: withDefault(props.minTickGap, yAxisDefaultProps.minTickGap),
          angle: withDefault(props.angle, yAxisDefaultProps.angle),
          hide: hide(),
          tickFormatter: tickFormatter(),
          padding: withDefault(props.padding, yAxisDefaultProps.padding),
          width: withDefault(props.width, yAxisDefaultProps.width),
          orientation: orientation(),
        };
      },
      {
        add: (next) => store.actions.cartesianAxis.addYAxis(next),
        replace: (prev, next) => store.actions.cartesianAxis.replaceYAxis({ prev, next }),
        remove: (prev) => store.actions.cartesianAxis.removeYAxis(prev),
      },
    );
  }

  const isPanorama = useIsPanorama();
  const dimensions = useAppSelector(
    (state) => ({
      viewBox: selectAxisViewBox(state),
      size: selectYAxisSize(state, yAxisId()),
    }),
    (a, b) => shallowEqual(a.viewBox, b.viewBox) && shallowEqual(a.size, b.size),
  );
  const ticks = useAppSelector((state) => selectTicksOfAxis(state, "yAxis", yAxisId(), isPanorama));
  // The store settings win over the props: when two axes share an ID, both draw what the chart uses.
  const settings = useAppSelector((state) => selectYAxisSettingsNoDefaults(state, yAxisId()));
  const axisRender = createMemo(
    () => {
      const p = store == null ? undefined : selectYAxisPosition(store.state, yAxisId());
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
  const axisProps = omit(props, "children", "dataKey", "domain", "width", "scale", "ticks", "type");

  return (
    <Show when={axisRender()}>
      {(ar) => (
        <>
          <CartesianAxis
            {...axisProps}
            axisType="yAxis"
            axisId={yAxisId()}
            layerRef={tickLabels.ref}
            labelRef={axisLabel.ref}
            x={ar().position.x}
            y={ar().position.y}
            tickTextProps={{
              width:
                props.width === "auto"
                  ? undefined
                  : withDefault(props.width, yAxisDefaultProps.width),
            }}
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
          <Show when={props.width === "auto" && !isLabelContentAFunction(props.label)}>
            <YAxisAutoWidth
              axisId={yAxisId()}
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
