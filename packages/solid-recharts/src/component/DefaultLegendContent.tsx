// Ported from recharts 3.11.3 src/component/DefaultLegendContent.tsx.
//
// TYPES + component. The legend slice/selectors need these types; the component
// renders the legend item list. Deviations: `ReactElement`→`Element`/dropped,
// `DataKey<any>`→`DataKey<unknown>`, `ReactNode`→`Element`, `CSSProperties`→
// `JSX.CSSProperties`, `className`→`class`, clsx→`class={[...]}`; `LegendItemSorter`
// is co-located here (reference keeps it in Legend.tsx) so the slice can import it
// without depending on the Legend component. `legendIcon` is a function that draws the icon, because
// Solid cannot clone an element.
import { For, Match, Show, Switch, createMemo, omit } from "solid-js";
import type { Element } from "solid-js";
import type { JSX } from "@solidjs/web";
import { DataKey, LegendType, MousePointer, SymbolType } from "../util/types";
import { Surface } from "../container/Surface";
import { getSymbolHalfWidth, Symbols } from "../shape/Symbols";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import type { RechartsFill } from "../fill/RechartsFill";
import { FillObjectDefinition, getFillUrl } from "../fill/fillDefinitions";
import { type ItemEventHandlers, adaptEventsOfChild } from "../util/adaptEventsOfChild";
import { useUniqueId } from "../util/useUniqueId";

const SIZE = 32;
/**
 * Fill definitions in an icon paint the whole icon, so they get its size.
 */
const ICON_BOUNDS = { width: SIZE, height: SIZE };

export type HorizontalAlignmentType = "center" | "left" | "right";
export type VerticalAlignmentType = "top" | "bottom" | "middle";

export type Formatter = (value: string | undefined, entry: LegendPayload, index: number) => Element;

export interface LegendPayload {
  value: string | undefined;
  type?: LegendType;
  color?: string;
  payload?: object;
  formatter?: Formatter;
  inactive?: boolean;
  /** Draws a custom icon in place of the symbols. Receives this entry without `legendIcon` and `fill`. */
  legendIcon?: (props: Omit<LegendPayload, "legendIcon" | "fill">) => JSX.Element;
  dataKey?: DataKey<unknown>;
  /**
   * The dots of the graphical item, if it draws one of the predefined symbols at its data points.
   * The legend icon then draws the same symbol, with the same colors as the dots.
   */
  dot?: LegendPayloadDot;
  /**
   * The fill object of the graphical item, if it paints its shapes with an SVG definition.
   * The `rect` icon, and the icons of filled symbols, draw the same definition with the base color in `color`.
   * Inactive items draw the plain inactive color.
   *
   * @since 3.11
   */
  fill?: RechartsFill;
}

/**
 * The dots that a graphical item draws at its data points, as the legend icon needs them.
 *
 * @since 3.11
 * @public
 */
export interface LegendPayloadDot {
  /**
   * The predefined symbol drawn at each data point.
   */
  symbol: SymbolType;
  /**
   * Fill of the dots, as they render in the chart, including the theme.
   */
  fill?: string;
  /**
   * Stroke of the dots, as they render in the chart, including the theme.
   */
  stroke?: string;
}

export type LegendItemSorter = "value" | "dataKey" | ((item: LegendPayload) => number | string);

export type ContentType = JSX.Element | ((props: Props) => JSX.Element);

export type LegendItemEventHandler = (
  data: LegendPayload,
  index: number,
  event: MousePointer,
) => void;

export interface Props extends Omit<
  ItemEventHandlers<LegendPayload>,
  "onClick" | "onMouseEnter" | "onMouseLeave"
> {
  iconSize?: number;
  iconType?: LegendType;
  layout?: "horizontal" | "vertical";
  align?: HorizontalAlignmentType;
  verticalAlign?: VerticalAlignmentType;
  inactiveColor?: string;
  formatter?: Formatter;
  payload?: ReadonlyArray<LegendPayload>;
  labelStyle?: JSX.CSSProperties;
  onClick?: LegendItemEventHandler;
  onMouseEnter?: LegendItemEventHandler;
  onMouseLeave?: LegendItemEventHandler;
}

export const defaultLegendContentDefaultProps = {
  align: "center",
  iconSize: 14,
  inactiveColor: "#ccc",
  layout: "horizontal",
  verticalAlign: "middle",
} as const satisfies Partial<Props>;

/**
 * Reads the dash pattern that a `plainline` icon copies from the graphical item.
 */
function getStrokeDasharray(input: unknown): string | undefined {
  if (typeof input === "object" && input !== null && "strokeDasharray" in input) {
    const { strokeDasharray } = input;
    if (typeof strokeDasharray === "string" || typeof strokeDasharray === "number") {
      return String(strokeDasharray);
    }
  }
  return undefined;
}

/**
 * Diameter of the symbol in the `line` legend icon, in the 32x32 icon coordinates.
 */
const LINE_ICON_SYMBOL_SIZE = 20;

/**
 * Stroke width of a dot symbol in the legend icon, in the 32x32 icon coordinates.
 * The icon is scaled down, so the stroke width of the dots in the chart would be too thin to see.
 */
const ICON_SYMBOL_STROKE_WIDTH = 3;

type DotColors = { fill: string | undefined; stroke: string | undefined };

const hasColor = (color: string | undefined): color is string => color != null && color !== "none";

/**
 * Colors of a dot symbol in the legend icon.
 * The icon follows the dots. An inactive item draws the stroke with the inactive color,
 * and the fill too when it comes from the item: equal to the item color or to the stroke.
 * Other fills, such as the white fill of the default Line dots, stay.
 */
function getIconDotColors(
  dot: LegendPayloadDot,
  data: LegendPayload,
  inactiveColor: string,
): DotColors {
  const { fill, stroke } = dot;
  if (!data.inactive) {
    return { fill, stroke };
  }
  const isItemFill = hasColor(fill) && (fill === data.color || fill === stroke);
  return {
    fill: isItemFill ? inactiveColor : fill,
    stroke: hasColor(stroke) ? inactiveColor : stroke,
  };
}

type DotIconProps = {
  dot: LegendPayloadDot;
  color: string | undefined;
  dotColors: DotColors;
};

/**
 * The `line` legend icon for a graphical item that draws one of the predefined symbols at its data points:
 * a line with that symbol in the middle, in place of the default circle.
 * The symbol has the same colors as the dots in the chart, and the line reaches the edge of the symbol.
 */
const LineWithSymbolIcon = (props: DotIconProps): JSX.Element => {
  const halfSize = SIZE / 2;
  const halfWidth = (): number =>
    getSymbolHalfWidth(props.dot.symbol, LINE_ICON_SYMBOL_SIZE, "diameter");
  return (
    <g class="recharts-legend-icon">
      <path
        stroke-width={4}
        fill="none"
        stroke={props.color}
        d={`M0,${halfSize}H${halfSize - halfWidth()}M${halfSize + halfWidth()},${halfSize}H${SIZE}`}
      />
      <Symbols
        type={props.dot.symbol}
        cx={halfSize}
        cy={halfSize}
        size={LINE_ICON_SYMBOL_SIZE}
        sizeType="diameter"
        fill={props.dotColors.fill ?? "none"}
        stroke={props.dotColors.stroke ?? props.color}
        strokeWidth={ICON_SYMBOL_STROKE_WIDTH}
        strokeLinejoin="round"
      />
    </g>
  );
};

/**
 * The legend icon that is the dot symbol itself, with the same colors as the dots in the chart.
 */
const DotSymbolIcon = (props: DotIconProps): JSX.Element => {
  const halfSize = SIZE / 2;
  const hasStroke = (): boolean => hasColor(props.dotColors.stroke);
  return (
    <Symbols
      fill={props.dotColors.fill ?? props.color}
      stroke={hasStroke() ? props.dotColors.stroke : undefined}
      strokeWidth={hasStroke() ? ICON_SYMBOL_STROKE_WIDTH : undefined}
      strokeLinejoin={hasStroke() ? "round" : undefined}
      cx={halfSize}
      cy={halfSize}
      // keep the stroke inside the icon
      size={hasStroke() ? SIZE - ICON_SYMBOL_STROKE_WIDTH : SIZE}
      sizeType="diameter"
      type={props.dot.symbol}
    />
  );
};

const LegendIcon = (props: {
  data: LegendPayload;
  iconType: LegendType | undefined;
  inactiveColor: string;
}): JSX.Element => {
  const color = (): string | undefined =>
    props.data.inactive ? props.inactiveColor : props.data.color;
  const preferredIcon = (): LegendType | undefined => props.iconType ?? props.data.type;
  // The shape-based icons ("circle", "star", …) are rendered through <Symbols>.
  const symbolType = (): SymbolType => {
    const icon = preferredIcon();
    // recharts passes an unset type to <Symbols>, whose default type is "circle".
    if (icon == null) {
      return "circle";
    }
    return icon === "none" || icon === "plainline" || icon === "line" || icon === "rect"
      ? "square"
      : icon;
  };
  const halfSize = SIZE / 2;
  const thirdSize = SIZE / 3;
  const sixthSize = SIZE / 6;

  /*
   * Filled icons paint with the fill definition of the graphical item.
   * The definition lives in this icon, so it does not depend on IDs elsewhere in the page.
   * The definition gets the size of the icon, so that patterns can scale their tiles to it.
   */
  const fillId = useUniqueId("recharts-legend-fill");
  const fillObject = (): RechartsFill | undefined =>
    props.data.inactive ? undefined : props.data.fill;
  const areaFill = (): string | undefined => (fillObject() == null ? color() : getFillUrl(fillId));
  const fillDefinition = (): JSX.Element => (
    <Show when={fillObject()}>
      {(fill) => (
        <defs>
          <FillObjectDefinition
            id={fillId}
            fillObject={fill()}
            color={color()}
            bounds={ICON_BOUNDS}
          />
        </defs>
      )}
    </Show>
  );

  const dotColors = (dot: LegendPayloadDot): DotColors =>
    getIconDotColors(dot, props.data, props.inactiveColor);

  return (
    <Show when={preferredIcon() !== "none"}>
      <Switch
        fallback={
          <>
            {fillDefinition()}
            <Symbols
              fill={areaFill()}
              cx={halfSize}
              cy={halfSize}
              size={SIZE}
              sizeType="diameter"
              type={symbolType()}
            />
          </>
        }
      >
        <Match when={preferredIcon() === "plainline"}>
          <line
            stroke-width={4}
            fill="none"
            stroke={color()}
            stroke-dasharray={getStrokeDasharray(props.data.payload)}
            x1={0}
            y1={halfSize}
            x2={SIZE}
            y2={halfSize}
            class="recharts-legend-icon"
          />
        </Match>
        <Match when={preferredIcon() === "line" ? props.data.dot : undefined}>
          {(dot) => <LineWithSymbolIcon dot={dot()} color={color()} dotColors={dotColors(dot())} />}
        </Match>
        <Match when={preferredIcon() === "line"}>
          <path
            stroke-width={4}
            fill="none"
            stroke={color()}
            // recharts' template literal, whitespace included (DefaultLegendContent.tsx:391-394).
            d={`M0,${halfSize}h${thirdSize}
            A${sixthSize},${sixthSize},0,1,1,${2 * thirdSize},${halfSize}
            H${SIZE}M${2 * thirdSize},${halfSize}
            A${sixthSize},${sixthSize},0,1,1,${thirdSize},${halfSize}`}
            class="recharts-legend-icon"
          />
        </Match>
        <Match when={preferredIcon() === "rect"}>
          {fillDefinition()}
          <path
            stroke="none"
            fill={areaFill()}
            d={`M0,${SIZE / 8}h${SIZE}v${(SIZE * 3) / 4}h${-SIZE}z`}
            class="recharts-legend-icon"
          />
        </Match>
        <Match when={props.data.legendIcon}>
          {(legendIcon) => <>{legendIcon()(omit(props.data, "legendIcon", "fill"))}</>}
        </Match>
        <Match when={preferredIcon() === props.data.dot?.symbol ? props.data.dot : undefined}>
          {(dot) => <DotSymbolIcon dot={dot()} color={color()} dotColors={dotColors(dot())} />}
        </Match>
      </Switch>
    </Show>
  );
};

/**
 * Rendered by default inside {@link Legend}; provide your own via the Legend
 * `content` prop to customize.
 */
export const DefaultLegendContent = (props: Props): JSX.Element => {
  const merged = resolveDefaultProps(props, defaultLegendContentDefaultProps);
  const theme = useRechartsTheme();

  const itemStyle = (): JSX.CSSProperties => ({
    display: merged.layout === "horizontal" ? "inline-block" : "block",
    "margin-right": "10px",
    "white-space": "nowrap",
  });
  const svgStyle: JSX.CSSProperties = {
    display: "inline-block",
    "vertical-align": "middle",
    "margin-right": "4px",
  };
  const listStyle = (): JSX.CSSProperties => ({
    padding: 0,
    margin: 0,
    "text-align": merged.layout === "horizontal" ? merged.align : "left",
  });

  const valueOf = (entry: LegendPayload, index: number): Element => {
    const finalFormatter = entry.formatter ?? merged.formatter;
    return finalFormatter ? finalFormatter(entry.value, entry, index) : entry.value;
  };

  // Shared by all items. Without a theme, only the explicit style.
  const labelStyle = createMemo((): JSX.CSSProperties => ({
    ...theme()?.typography,
    color: undefined,
    ...theme()?.legend?.labelStyle,
    ...props.labelStyle,
  }));

  const labelStyleOf = (entry: LegendPayload): JSX.CSSProperties => ({
    ...labelStyle(),
    color: entry.inactive
      ? merged.inactiveColor
      : (labelStyle().color ?? entry.color ?? theme()?.typography?.color),
    "white-space": labelStyle()["white-space"] ?? "normal",
    "overflow-wrap": labelStyle()["overflow-wrap"] ?? "break-word",
  });

  /*
   * The items that draw, with the index of their entry in the payload: recharts renders nothing for an
   * entry of type `none`, and keys and numbers the items by that index (DefaultLegendContent.tsx:440-480).
   */
  const items = createMemo<ReadonlyArray<{ entry: LegendPayload; index: number }>>(
    () =>
      merged.payload?.flatMap((entry, index) =>
        entry.type === "none" ? [] : [{ entry, index }],
      ) ?? [],
  );

  return (
    <Show when={merged.payload && merged.payload.length}>
      <ul class="recharts-default-legend" style={listStyle()}>
        {/* Keyed by index, so an item keeps its element (hover, focus) when the payload changes. */}
        <For each={items()} keyed={(item) => item.index}>
          {(item) => (
            <li
              class={[
                "recharts-legend-item",
                `legend-item-${item().index}`,
                item().entry.inactive ? "inactive" : undefined,
              ]}
              style={itemStyle()}
              {...adaptEventsOfChild(
                props,
                () => item().entry,
                () => item().index,
                [],
              )}
            >
              <Surface
                width={merged.iconSize}
                height={merged.iconSize}
                viewBox={{ x: 0, y: 0, width: SIZE, height: SIZE }}
                style={svgStyle}
                aria-label={
                  item().entry.value == null ? "legend icon" : `${item().entry.value} legend icon`
                }
              >
                <LegendIcon
                  data={item().entry}
                  iconType={merged.iconType}
                  inactiveColor={merged.inactiveColor}
                />
              </Surface>
              <span class="recharts-legend-item-text" style={labelStyleOf(item().entry)}>
                {valueOf(item().entry, item().index)}
              </span>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
};
