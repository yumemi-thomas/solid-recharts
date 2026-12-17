// Ported from recharts 3.11.3 src/cartesian/CartesianAxis.tsx.
//
// Solid deviations:
//  - `className` -> `class`, also in the props of a function-form `tick`.
//  - The imperative ref (getCalculatedWidth/Height) becomes two callback refs, `layerRef` and `labelRef`:
//    XAxis and YAxis measure the elements themselves.
//  - The tick font is measured again when the styles of the axis change, not only when the labels mount.
//  - The viewBox for thinning the ticks defaults to the axis box. It has the same size along the axis
//    as the plot area, and getTicks reads nothing else.
//  - Element-form `tick` and `label` are not supported: Solid can't clone an element with new props.
//    Use the function form.
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { shallowEqual, shallowEqualItems } from "../util/ShallowEqual";
import { createEffect, createMemo, createSignal, For, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { getTicks } from "./getTicks";
import { Layer } from "../container/Layer";
import {
  CartesianLabelContextProvider,
  CartesianLabelFromLabelProp,
  type ImplicitLabelType,
} from "../component/Label";
import {
  isValidTextAnchor,
  Text,
  type Props as TextProps,
  type TextAnchor,
  type TextVerticalAnchor,
} from "../component/Text";
import { isNullish, isNumber } from "../util/DataUtils";
import type {
  AxisInterval,
  CartesianTickContentProps,
  CartesianTickItem,
  CartesianTickSettings,
  CartesianViewBox,
  CartesianViewBoxRequired,
  Coordinate,
  RectangleCoordinate,
  TickProp,
} from "../util/types";
import {
  svgPropertiesNoEvents,
  svgPropertiesNoEventsFromUnknown,
  svgPropertiesNoEventsFromUnknownKeepCase,
  svgPropertiesNoEventsKeepCase,
} from "../util/svgPropertiesNoEvents";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import { pickEventHandlers } from "../util/adaptEventHandlers";
import type { AxisId, XAxisOrientation, YAxisOrientation } from "../state/cartesianAxisSlice";
import { type ZIndexable, ZIndexLayer } from "../zIndex/ZIndexLayer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import type { Styles1D, TextStyles } from "../theme/RechartsTheme";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import { RenderedTicksReporter } from "./RenderedTicksReporter";

/** The orientation of the axis in correspondence to the chart */
export type Orientation = XAxisOrientation | YAxisOrientation;

type AxisLabelPadding = { top?: number; bottom?: number; left?: number; right?: number } | string;

function getTickLineCoord(
  data: CartesianTickItem,
  x: number,
  y: number,
  width: number,
  height: number,
  orientation: Orientation,
  tickSize: number,
  mirror: boolean,
  tickMargin: number,
): { line: RectangleCoordinate; tick: Coordinate } {
  let x1, x2, y1, y2, tx, ty;
  const sign = mirror ? -1 : 1;
  const finalTickSize = data.tickSize || tickSize;
  const tickCoord = isNumber(data.tickCoord) ? data.tickCoord : data.coordinate;

  switch (orientation) {
    case "top":
      x1 = x2 = data.coordinate;
      y2 = y + +!mirror * height;
      y1 = y2 - sign * finalTickSize;
      ty = y1 - sign * tickMargin;
      tx = tickCoord;
      break;
    case "left":
      y1 = y2 = data.coordinate;
      x2 = x + +!mirror * width;
      x1 = x2 - sign * finalTickSize;
      tx = x1 - sign * tickMargin;
      ty = tickCoord;
      break;
    case "right":
      y1 = y2 = data.coordinate;
      x2 = x + +mirror * width;
      x1 = x2 + sign * finalTickSize;
      tx = x1 + sign * tickMargin;
      ty = tickCoord;
      break;
    default:
      x1 = x2 = data.coordinate;
      y2 = y + +mirror * height;
      y1 = y2 + sign * finalTickSize;
      ty = y1 + sign * tickMargin;
      tx = tickCoord;
      break;
  }

  return { line: { x1, y1, x2, y2 }, tick: { x: tx, y: ty } };
}

function getTickTextAnchor(orientation: Orientation, mirror: boolean): TextAnchor {
  switch (orientation) {
    case "left":
      return mirror ? "start" : "end";
    case "right":
      return mirror ? "end" : "start";
    default:
      return "middle";
  }
}

function getTickVerticalAnchor(orientation: Orientation, mirror: boolean): TextVerticalAnchor {
  switch (orientation) {
    case "left":
    case "right":
      return "middle";
    case "top":
      return mirror ? "start" : "end";
    default:
      return mirror ? "end" : "start";
  }
}

export type Unit = string | number;

type WithoutEvents<T> = { [K in keyof T as K extends `on${string}` ? never : K]: T[K] };

/**
 * The SVG props that an axis passes on to its lines and tick labels.
 * Event handlers are separate, because an axis calls them with the tick.
 */
export type AxisSvgProps = Omit<
  WithoutEvents<CamelSvgProps<JSX.GSVGAttributes<SVGGElement>>>,
  "children" | "class" | "ref" | "style" | "textAnchor"
> & {
  style?: JSX.CSSProperties;
  /** Overrides the `text-anchor` that the tick labels get from the orientation. */
  textAnchor?: TextAnchor;
};

export interface CartesianAxisProps
  extends AxisSvgProps, ZIndexable, ItemEventHandlers<CartesianTickItem> {
  /** If set, the rendered ticks are available to {@link useXAxisTicks} and {@link useYAxisTicks}. */
  axisId?: AxisId;
  /** Which axis this is. @defaultValue "xAxis" */
  axisType?: "xAxis" | "yAxis";
  /** Left offset of the axis box. @defaultValue 0 */
  x?: number;
  /** @defaultValue 0 */
  y?: number;
  /** An axis without a width renders nothing. @defaultValue 0 */
  width?: number;
  /** An axis without a height renders nothing. @defaultValue 0 */
  height?: number;
  orientation?: Orientation;
  ticks?: ReadonlyArray<CartesianTickItem>;
  tickSize?: number;
  tickMargin?: number;
  mirror?: boolean;
  /** Color of the axis line, the tick lines and the tick labels. */
  stroke?: string;
  /** Boolean toggles the axis line; an object both shows it and styles it (SVG props). @defaultValue true */
  axisLine?: boolean | CamelSvgProps<JSX.LineSVGAttributes<SVGLineElement>>;
  /** Boolean toggles the tick lines; an object both shows them and styles them (SVG props). @defaultValue true */
  tickLine?: boolean | CamelSvgProps<JSX.LineSVGAttributes<SVGLineElement>>;
  tick?: CartesianTickSettings | TickProp<CartesianTickContentProps>;
  tickFormatter?: (value: unknown, index: number) => string;
  /**
   * The recharts viewBox of the chart. Accepted for API parity; the axis title is
   * positioned from the axis box (x/y/width/height) just like recharts.
   */
  viewBox?: CartesianViewBox;
  /**
   * Recharts ignores `scale` on CartesianAxis since 3.0 (it reads ticks directly).
   * Accepted for API parity and ignored.
   */
  scale?: unknown;
  interval?: AxisInterval;
  /** Min px gap kept between rendered ticks during interval thinning. @defaultValue 5 */
  minTickGap?: number;
  /** Axis name, forwarded to a function-form tick's props (default undefined). */
  name?: string;
  /** Tick label rotation, forwarded to a function-form tick's props. @defaultValue 0 */
  angle?: number;
  /** Axis padding, forwarded verbatim to a function-form tick's props. */
  padding?: AxisLabelPadding;
  unit?: Unit;
  hide?: boolean;
  /** Extra CSS class(es) joined onto the axis `<Layer>` (recharts: `className`). */
  class?: string;
  /**
   * Additional props merged into each tick `<Text>` element (recharts `tickTextProps`).
   * Applied after the internally computed tick props, so they win.
   */
  tickTextProps?: TextProps;
  /** Axis title — string/number/object/function/`true`, or a `<Label>` child. */
  label?: ImplicitLabelType;
  /**
   * Callback receiving the `<g>` of the tick labels. XAxis and YAxis measure the labels for
   * `height="auto"` / `width="auto"`.
   */
  layerRef?: (el: SVGGElement) => void;
  /**
   * Callback receiving the rendered axis label `<text>` (when `label` is a string, number,
   * object or `true`). XAxis/YAxis measure it for `height="auto"` / `width="auto"` — recharts'
   * `labelRef`.
   */
  labelRef?: (el: SVGTextElement) => void;
  children?: JSX.Element;
}

export const defaultCartesianAxisProps = {
  axisType: "xAxis",
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  orientation: "bottom",
  tickLine: true,
  axisLine: true,
  tick: true,
  mirror: false,
  minTickGap: 5,
  tickSize: 6,
  tickMargin: 2,
  interval: "preserveEnd",
  zIndex: DefaultZIndexes.axis,
} as const satisfies Partial<CartesianAxisProps>;

const defaultLegacyAxisThemeProps: Styles1D = {
  stroke: "#666",
};

const emptyTextThemeProps: TextStyles = {};

const noTicks: ReadonlyArray<CartesianTickItem> = [];

const getAxisLineCoord = (
  x: number,
  y: number,
  width: number,
  height: number,
  orientation: Orientation,
  mirror: boolean,
): RectangleCoordinate => {
  if (orientation === "top" || orientation === "bottom") {
    const needHeight = +(
      (orientation === "top" && !mirror) ||
      (orientation === "bottom" && mirror)
    );
    return { x1: x, y1: y + needHeight * height, x2: x + width, y2: y + needHeight * height };
  }
  const needWidth = +((orientation === "left" && !mirror) || (orientation === "right" && mirror));
  return { x1: x + needWidth * width, y1: y, x2: x + needWidth * width, y2: y + height };
};

/** The `class` of an option that can also be a boolean or a function. */
const getOptionClass = (option: unknown): string | undefined =>
  typeof option === "object" &&
  option != null &&
  "class" in option &&
  typeof option.class === "string"
    ? option.class
    : undefined;

type Stringifiable = { toString(): string };

export const isStringifiable = (value: unknown): value is Stringifiable =>
  value != null && typeof value.toString === "function";

// recharts prints a tick value as `String(value)`: whatever the value says about itself,
// so a Date (or a moment object) shows its own `toString()`. A nullish value prints nothing.
const tickValueToString = (value: unknown): string => (isStringifiable(value) ? String(value) : "");

type TickFont = { fontSize: string; letterSpacing: string };

const isSameFont = (a: TickFont, b: TickFont): boolean =>
  a.fontSize === b.fontSize && a.letterSpacing === b.letterSpacing;

type PositionedTick = { entry: CartesianTickItem; line: RectangleCoordinate; tick: Coordinate };

export const CartesianAxis = (outsideProps: CartesianAxisProps): JSX.Element => {
  const props = resolveDefaultProps(outsideProps, defaultCartesianAxisProps);

  const axisTheme = useBackwardsCompatibleTheme<Styles1D>(
    (theme) => theme.axis,
    () => props,
    defaultLegacyAxisThemeProps,
  );
  const typography = useBackwardsCompatibleTheme<TextStyles>(
    (theme) => theme.typography,
    () => emptyTextThemeProps,
    emptyTextThemeProps,
  );

  const ownSvgProps = omit(props, "children", "label", "ticks");
  const lineProps = createMemo(
    (): Record<string, unknown> => ({
      ...svgPropertiesNoEvents({ ...ownSvgProps }),
      stroke: axisTheme().stroke,
      "stroke-width": axisTheme().strokeWidth,
      "stroke-opacity": axisTheme().strokeOpacity,
      "stroke-dasharray": axisTheme().strokeDasharray,
      fill: "none",
    }),
    { equals: shallowEqual },
  );
  const tickTextSvgProps = createMemo(() => svgPropertiesNoEventsKeepCase({ ...ownSvgProps }), {
    equals: shallowEqual,
  });
  const labelsStyle = createMemo((): JSX.CSSProperties => ({ ...typography(), ...props.style }));

  const [labelsGroup, setLabelsGroup] = createSignal<SVGGElement | undefined>(undefined, {
    ownedWrite: true,
  });
  const [font, setFont] = createSignal<TickFont>(
    { fontSize: "", letterSpacing: "" },
    { equals: isSameFont },
  );
  createEffect(
    () => ({
      group: labelsGroup(),
      // the labels can get another font from any of these
      dependencies: [labelsStyle(), props.fontSize, props.letterSpacing, props.class, props.tick],
    }),
    ({ group }) => {
      const tick = group?.getElementsByClassName("recharts-cartesian-axis-tick-value")[0];
      if (tick != null) {
        const { fontSize, letterSpacing } = window.getComputedStyle(tick);
        setFont({ fontSize, letterSpacing });
      }
    },
  );

  const viewBox = (): CartesianViewBoxRequired => {
    const vb = props.viewBox;
    if (vb != null && isNumber(vb.width) && isNumber(vb.height)) {
      return { x: vb.x ?? 0, y: vb.y ?? 0, width: vb.width, height: vb.height };
    }
    return { x: props.x, y: props.y, width: props.width, height: props.height };
  };

  const eventHandlers = createMemo(() => pickEventHandlers(props));
  // A custom tick or event handler can distinguish two equal entries by identity.
  const exposesEntry = () =>
    typeof props.tick === "function" || Object.keys(eventHandlers()).length > 0;
  const finalTicks = createMemo<ReadonlyArray<CartesianTickItem>>((previous) => {
    const ticks = getTicks(
      {
        angle: props.angle,
        interval: props.interval,
        minTickGap: props.minTickGap,
        orientation: props.orientation,
        tick: props.tick,
        tickFormatter: props.tickFormatter,
        ticks: props.ticks ?? noTicks,
        unit: isNullish(props.unit) ? undefined : String(props.unit),
        viewBox: viewBox(),
      },
      font().fontSize,
      font().letterSpacing,
    );
    return exposesEntry() === false && previous != null && shallowEqualItems(previous, ticks)
      ? previous
      : ticks;
  });

  const tickDimensions = createMemo(
    () => ({ width: props.width, height: props.height, visibleTicksCount: finalTicks().length }),
    { equals: shallowEqual },
  );

  // A tick that did not move keeps its object, so that only the ticks that changed render again.
  const positionedTicks = createMemo<ReadonlyArray<PositionedTick>>((previous) => {
    const compareByIdentity = exposesEntry();
    return finalTicks().map((entry, i) => {
      const current = {
        entry,
        ...getTickLineCoord(
          entry,
          props.x,
          props.y,
          props.width,
          props.height,
          props.orientation,
          props.tickSize,
          props.mirror,
          props.tickMargin,
        ),
      };
      const prev = previous?.[i];
      return prev != null &&
        (compareByIdentity ? entry === prev.entry : shallowEqual(entry, prev.entry)) &&
        shallowEqual(current.tick, prev.tick) &&
        shallowEqual(current.line, prev.line)
        ? prev
        : current;
    });
  });

  const textAnchor = (): TextAnchor =>
    isValidTextAnchor(props.textAnchor)
      ? props.textAnchor
      : getTickTextAnchor(props.orientation, props.mirror);
  const verticalAnchor = (): TextVerticalAnchor =>
    getTickVerticalAnchor(props.orientation, props.mirror);

  const getTickText = (value: unknown, index: number): string =>
    `${typeof props.tickFormatter === "function" ? props.tickFormatter(value, index) : tickValueToString(value)}${props.unit || ""}`;

  const defaultPadding = (): AxisLabelPadding =>
    props.axisType === "yAxis" ? { top: 0, bottom: 0 } : { left: 0, right: 0 };

  /** The props of a tick label, for a custom `tick` and for the default Text alike. */
  const getTickProps = (item: PositionedTick, index: number): CartesianTickContentProps => {
    const tickTextProps: Record<string, unknown> = { ...props.tickTextProps };
    const customTickProps =
      typeof props.tick === "function"
        ? null
        : svgPropertiesNoEventsFromUnknownKeepCase(props.tick);
    const { entry } = item;
    const axisClass = [`recharts-${props.axisType} ${props.axisType}`, props.class]
      .filter(Boolean)
      .join(" ");
    return {
      verticalAnchor: verticalAnchor(),
      ...tickTextSvgProps(),
      textAnchor: textAnchor(),
      stroke: "none",
      fill: axisTheme().stroke,
      x: item.tick.x,
      y: item.tick.y,
      width: tickDimensions().width,
      height: tickDimensions().height,
      name: props.name,
      orientation: props.orientation,
      index,
      // The tick as getTicks returns it, as recharts passes it (CartesianAxis.tsx:496).
      payload: entry,
      visibleTicksCount: tickDimensions().visibleTicksCount,
      tickFormatter: props.tickFormatter,
      padding: props.padding ?? defaultPadding(),
      ...tickTextProps,
      angle: props.tickTextProps?.angle ?? props.angle ?? 0,
      ...customTickProps,
      class: `${axisClass} recharts-cartesian-axis-tick-value`,
    };
  };

  const isVisible = createMemo(() => !props.hide && props.width > 0 && props.height > 0);

  return (
    <Show when={isVisible()}>
      <ZIndexLayer zIndex={props.zIndex}>
        <Layer
          class={[
            `recharts-cartesian-axis recharts-${props.axisType} ${props.axisType}`,
            props.class,
          ]}
        >
          <Show when={props.axisLine}>
            <line
              {...lineProps()}
              {...svgPropertiesNoEventsFromUnknown(props.axisLine)}
              fill="none"
              {...getAxisLineCoord(
                props.x,
                props.y,
                props.width,
                props.height,
                props.orientation,
                props.mirror,
              )}
              class={["recharts-cartesian-axis-line", getOptionClass(props.axisLine)]}
            />
          </Show>
          <g class={`recharts-cartesian-axis-ticks recharts-${props.axisType}-ticks`}>
            <Show when={props.axisId != null}>
              <RenderedTicksReporter
                ticks={finalTicks()}
                axisId={props.axisId ?? 0}
                axisType={props.axisType}
              />
            </Show>
            <Show when={positionedTicks().length > 0}>
              <ZIndexLayer zIndex={DefaultZIndexes.label}>
                <g
                  class={`recharts-cartesian-axis-tick-labels recharts-${props.axisType}-tick-labels`}
                  style={labelsStyle()}
                  ref={(element) => {
                    setLabelsGroup(element);
                    outsideProps.layerRef?.(element);
                  }}
                >
                  <For each={positionedTicks()} keyed={false}>
                    {(item, index) => (
                      <g
                        class="recharts-layer recharts-cartesian-axis-tick-label"
                        {...adaptEventsOfChild(
                          eventHandlers(),
                          () => item().entry,
                          () => index,
                          [],
                        )}
                      >
                        {typeof props.tick === "function" ? (
                          props.tick(getTickProps(item(), index))
                        ) : (
                          <Text
                            {...getTickProps(item(), index)}
                            class={[
                              "recharts-cartesian-axis-tick-value",
                              getOptionClass(props.tick),
                            ]}
                          >
                            {getTickText(item().entry.value, index)}
                          </Text>
                        )}
                      </g>
                    )}
                  </For>
                </g>
              </ZIndexLayer>
              <g class={`recharts-cartesian-axis-tick-lines recharts-${props.axisType}-tick-lines`}>
                <For each={positionedTicks()} keyed={false}>
                  {(item) => (
                    <Layer class="recharts-cartesian-axis-tick">
                      <Show when={props.tickLine}>
                        <line
                          {...lineProps()}
                          {...svgPropertiesNoEventsFromUnknown(props.tickLine)}
                          {...item().line}
                          class={[
                            "recharts-cartesian-axis-tick-line",
                            getOptionClass(props.tickLine),
                          ]}
                        />
                      </Show>
                    </Layer>
                  )}
                </For>
              </g>
            </Show>
          </g>
          {/* The `label` prop and any `<Label>` child are positioned against the axis box. */}
          <CartesianLabelContextProvider
            x={props.x}
            y={props.y}
            width={props.width}
            height={props.height}
            lowerWidth={props.width}
            upperWidth={props.width}
          >
            <CartesianLabelFromLabelProp label={props.label} labelRef={outsideProps.labelRef} />
            {props.children}
          </CartesianLabelContextProvider>
        </Layer>
      </ZIndexLayer>
    </Show>
  );
};
