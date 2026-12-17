// Ported from recharts 3.11.3 src/chart/SunburstChart.tsx.
//
// Solid deviations: `RegisterGraphicalItemId` -> `useUniqueId`; the tooltip portal is handled by
// RechartsWrapper; the layout is one memo, and sectors are keyed by their tooltip index, so that their
// elements survive a data, size or theme change; `es-toolkit get` -> a small path getter;
// the element form of `label` is not supported (no cloneElement).
import { createMemo, For, Match, omit, Show, Switch } from "solid-js";
import type { JSX } from "@solidjs/web";
import { scaleLinear } from "d3-scale";
import { Surface } from "../container/Surface";
import { Layer } from "../container/Layer";
import { Sector, type SectorProps } from "../shape/Sector";
import type { Props as TextProps } from "../component/Text";
import type { LabelText, Props as LabelProps } from "../component/Label";
import {
  type ImplicitLabelListType,
  LabelList,
  type LabelTextOf,
  LabelTextProvider,
  type PolarLabelListEntry,
  PolarLabelListContextProvider,
  type Props as LabelListProps,
} from "../component/LabelList";
import { polarToCartesian } from "../util/PolarUtils";
import { ReportChartMargin, useChartHeight, useChartWidth } from "../context/chartLayoutContext";
import { RechartsWrapper } from "./RechartsWrapper";
import { RechartsStoreProvider } from "../state/RechartsStoreProvider";
import { ReportEventSettings } from "../state/ReportEventSettings";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import { useAppStore } from "../state/hooks";
import { useUniqueId } from "../util/useUniqueId";
import { type RequiresDefaultProps, resolveDefaultProps } from "../util/resolveDefaultProps";
import { svgPropertiesNoEventsFromUnknownKeepCase } from "../util/svgPropertiesNoEvents";
import { svgPropertiesAndEventsKeepCase } from "../util/svgPropertiesAndEvents";
import type {
  TooltipIndex,
  TooltipPayloadConfiguration,
  TooltipPayloadSearcher,
} from "../state/tooltipSlice";
import type { RechartsRootState } from "../state/store";
import type { Coordinate, DataKey, EventThrottlingProps, Margin, Percent } from "../util/types";
import type { GraphicalItemStyle, LabelTheme } from "../theme/RechartsTheme";
import { withFillColor } from "../theme/themeFill";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { getOwnStyles, hasOwnColors, withoutColors } from "../theme/dataEntryStyles";
import { getEffectivePageBackground } from "../theme/pageBackground";
import type { RechartsFill } from "../fill/RechartsFill";
import { readEntryFill, splitFill } from "../fill/fillDefinitions";
import { AllZIndexPortals } from "../zIndex/ZIndexPortal";
import { getEntryClassFromUnknown } from "../util/getClassFromUnknown";
import {
  DataLabelColorsContextProvider,
  DataLabelThemeContextProvider,
  filledShapeLabelColors,
} from "../theme/labelTheme";

/**
 * @public
 */
export interface SunburstData {
  [key: string]: unknown;
  name: string;
  value?: number;
  /**
   * A color, or a {@link RechartsFill} object with an SVG definition, such as a pattern or a gradient.
   */
  fill?: string | RechartsFill;
  tooltipIndex?: TooltipIndex;
  children?: SunburstData[];
}

/**
 * We require tooltipIndex on each node internally to track which node is active in the tooltip.
 * This is not required from the outside user - we can calculate it as we traverse the tree.
 */
interface SunburstNode extends SunburstData {
  tooltipIndex: TooltipIndex;
}

/**
 * @public
 */
export interface SunburstChartProps extends EventThrottlingProps {
  class?: string;
  /**
   * The source data. Each element should be an object.
   * The properties of each object represent the values of different data dimensions.
   *
   * Use the `dataKey` prop to specify which properties to use.
   *
   * @example data={[{ name: 'a', value: 12, fill: '#8884d8' }, { name: 'b', value: 5, fill: '#83a6ed' }]}
   */
  data: SunburstData;
  /**
   * The width of chart container.
   * Can be a number or a percent string like "100%".
   *
   * @see {@link https://recharts.github.io/en-US/guide/sizes/ Chart sizing guide}
   */
  width?: number | Percent;
  /**
   * The height of chart container.
   * Can be a number or a percent string like "100%".
   *
   * @see {@link https://recharts.github.io/en-US/guide/sizes/ Chart sizing guide}
   */
  height?: number | Percent;
  /**
   * If true, then it will listen to container size changes and adapt the SVG chart accordingly.
   * If false, then it renders the chart at the specified width and height and will stay that way
   * even if the container size changes.
   *
   * This is similar to ResponsiveContainer but without the need for an extra wrapper component.
   * The `responsive` prop also uses standard CSS sizing rules, instead of custom resolution logic (like ResponsiveContainer does).
   * @default false
   */
  responsive?: boolean;
  /**
   * Distance between sectors.
   *
   * @defaultValue 2
   */
  padding?: number;
  /**
   * Decides how to extract value from the data.
   *
   * @defaultValue value
   */
  dataKey?: string;
  /**
   * Name represents each sector in the tooltip.
   * This allows you to extract the name from the data:
   *
   * - `string`: the name of the field in the data object;
   * - `number`: the index of the field in the data;
   * - `function`: a function that receives the data object and returns the name.
   *
   * @defaultValue name
   */
  nameKey?: DataKey<unknown>;
  /**
   * Padding between each hierarchical level.
   */
  ringPadding?: number;
  /**
   * The radius of the inner circle at the center of the chart.
   *
   * @defaultValue 50
   */
  innerRadius?: number;
  /**
   * Outermost edge of the chart.
   * Defaults to the max possible radius for a circle inscribed in the chart container
   */
  outerRadius?: number;
  /**
   * The x-coordinate of center in pixels.
   * If undefined, it will be set to half of the chart width.
   */
  cx?: number;
  /**
   * The y-coordinate of center in pixels.
   * If undefined, it will be set to half of the chart height.
   */
  cy?: number;
  /** Angle in degrees from which the chart should start. */
  startAngle?: number;
  /** Angle, in degrees, at which the chart should end. */
  endAngle?: number;
  children?: JSX.Element;
  /**
   * The fill of the sectors: a color, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. A node in the data can set its own `fill` the same way.
   * If the fill object has no `color`, the definition gets the color the sector would have without it.
   *
   * @example <SunburstChart data={data} fill={{ color: '#8884d8', definition: pattern(patterns.dots) }} />
   */
  fill?: string | RechartsFill;
  stroke?: string;
  /**
   * An object with text options to control the appearance of the default chart labels.
   * Shared SVG styles also apply to the `label` prop; explicit label props win.
   *
   * @deprecated Prefer `label` for new code. Text-specific options remain supported for default labels.
   */
  textOptions?: TextProps;
  /**
   * Renders one label for each sector. Options:
   * - `true`: renders default labels;
   * - `false`: no labels are rendered;
   * - `object`: the props of LabelList component;
   * - `function`: a render function of custom label.
   *
   * Explicit LabelList children render independently of this prop.
   *
   * @defaultValue true
   * @since 3.11
   * @example <SunburstChart data={data} label={{ dataKey: 'name', background: true }} />
   */
  label?: ImplicitLabelListType;

  onMouseEnter?: (node: SunburstData, e: MouseEvent) => void;

  onMouseLeave?: (node: SunburstData, e: MouseEvent) => void;

  onClick?: (node: SunburstData) => void;
  style?: JSX.CSSProperties;
  id?: string;
}

const defaultTextProps = {
  fontWeight: "bold",
  paintOrder: "stroke fill",
  fontSize: ".75rem",
  stroke: "#FFF",
  fill: "black",
  pointerEvents: "none",
} as const satisfies TextProps;

export const sunburstDefaultProps = {
  padding: 2,
  dataKey: "value",
  nameKey: "name",
  ringPadding: 2,
  innerRadius: 50,
  fill: "#333",
  stroke: "#FFF",
  textOptions: defaultTextProps,
  label: true,
  startAngle: 0,
  endAngle: 360,
  responsive: false,
} as const satisfies Partial<SunburstChartProps>;

/**
 * Default props when a theme is active.
 * The legacy colors and label styles do not apply, the theme provides these instead.
 */
const {
  fill: _fill,
  stroke: _stroke,
  textOptions: _textOptions,
  ...themedSunburstDefaultProps
} = sunburstDefaultProps;

type ResolvedSunburstChartProps = RequiresDefaultProps<
  SunburstChartProps,
  typeof themedSunburstDefaultProps
>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v != null;
const isArr = (v: unknown): v is ReadonlyArray<unknown> => Array.isArray(v);

// Resolves a tooltip index path (e.g. "[0]children[1]") against the children array.
export const sunburstPayloadSearcher: TooltipPayloadSearcher = (
  data: unknown,
  activeIndex: TooltipIndex,
): unknown => {
  if (activeIndex == null) {
    return undefined;
  }
  let current: unknown = data;
  for (const token of String(activeIndex).match(/children|\d+/g) ?? []) {
    if (token === "children") {
      current = isObj(current) ? current.children : undefined;
    } else {
      current = isArr(current) ? current[Number(token)] : undefined;
    }
  }
  return current;
};

const addToSunburstNodeIndex = (
  indexInChildrenArr: number,
  activeTooltipIndexSoFar: TooltipIndex | undefined = "",
): string => `${activeTooltipIndexSoFar}children[${indexInChildrenArr}]`;

const getMaxDepthOf = (node: SunburstData): number =>
  !node.children || node.children.length === 0
    ? 1
    : 1 + Math.max(...node.children.map(getMaxDepthOf));

// d3's scaleLinear coerces with `+value`, as recharts passes the raw `dataKey` value to it: a node
// without a value scales to NaN (recharts SunburstChart.tsx:592, 651).
function toScaleInput(value: unknown): number {
  return Number(value);
}

/**
 * The Text of a default label: the Text-only options and baseline of the chart, while LabelList
 * supplies the sector coordinates, branch label theme, and background layering (recharts
 * SunburstChart.tsx:333-364, SunburstLabelContent).
 */
function getSunburstLabelText(
  label: LabelProps,
  textOptions: TextProps | undefined,
  isThemed: boolean,
): LabelText {
  const rest = omit(label, "value", "fill", "style", "background", "halo", "x", "y", "children");
  return {
    attributes: { ...textOptions, ...svgPropertiesAndEventsKeepCase({ ...rest }) },
    text: {
      class: label.class,
      x: label.x,
      y: label.y,
      fill: isThemed ? label.fill : textOptions?.fill,
      style: label.style,
      alignmentBaseline: "middle",
      textAnchor: "middle",
      background: label.background,
      halo: label.halo,
      children: label.value,
    },
  };
}

function isLabelListProps(label: ImplicitLabelListType | undefined): label is LabelListProps {
  return typeof label === "object" && label !== null && !("nodeType" in label);
}

function getSharedLabelStyle(
  textOptions: TextProps | undefined,
  label: LabelListProps,
): JSX.CSSProperties | undefined {
  const textStyle = textOptions?.style;
  if (textStyle == null) {
    return label.style;
  }
  // Shared CSS fill must not take precedence over an explicit label fill prop.
  if (label.fill != null) {
    const sharedStyle = omit(textStyle, "fill");
    return { ...sharedStyle, ...label.style };
  }
  return { ...textStyle, ...label.style };
}

function SunburstLabels(props: Pick<SunburstChartProps, "label" | "textOptions">): JSX.Element {
  const theme = useRechartsTheme();
  // Called by the LabelList as it builds its labels, which tracks what it reads.
  const labelTextOf: LabelTextOf = (label) =>
    getSunburstLabelText(label, props.textOptions, theme() != null);
  const textProps = createMemo<LabelListProps>(() => {
    const {
      ref: _ref,
      children: _children,
      offset: _offset,
      class: className,
      id,
      ...rest
    } = props.textOptions ?? {};
    return {
      ...rest,
      id: typeof id === "string" ? id : undefined,
      class: typeof className === "string" ? className : undefined,
    };
  });
  const customContent = createMemo(() =>
    typeof props.label === "function" ? props.label : undefined,
  );
  const labelListProps = createMemo(() =>
    isLabelListProps(props.label) ? props.label : undefined,
  );
  return (
    <Switch>
      <Match when={props.label == null || props.label === true}>
        <LabelTextProvider value={labelTextOf}>
          <LabelList {...textProps()} pointerEvents={textProps().pointerEvents ?? "none"} />
        </LabelTextProvider>
      </Match>
      <Match when={customContent()}>
        {(custom) => (
          <LabelList
            {...textProps()}
            content={custom()}
            pointerEvents={textProps().pointerEvents ?? "none"}
          />
        )}
      </Match>
      <Match when={labelListProps()}>
        {(label) => (
          <LabelList
            {...textProps()}
            textBreakAll={props.textOptions?.breakAll}
            {...label()}
            style={getSharedLabelStyle(props.textOptions, label())}
            pointerEvents={label().pointerEvents ?? textProps().pointerEvents ?? "none"}
          />
        )}
      </Match>
    </Switch>
  );
}

/**
 * Styles that the chart takes from the theme.
 * Undefined if there is no theme, in which case the chart renders with its legacy styles.
 */
type SunburstThemeStyles = {
  graphicalItems: ReadonlyArray<GraphicalItemStyle>;
  /**
   * The color behind the chart.
   * Separators are painted in this color, so that they read as gaps.
   */
  pageBackground: string | undefined;
};

function readEntryStroke(entry: SunburstData): string | undefined {
  return typeof entry.stroke === "string" ? entry.stroke : undefined;
}

function readEntryStrokeWidth(entry: SunburstData): string | number | undefined {
  const { strokeWidth } = entry;
  return typeof strokeWidth === "number" || typeof strokeWidth === "string"
    ? strokeWidth
    : undefined;
}

type SectorPropsInput = {
  entry: SunburstData;
  /**
   * Resolved fill of the parent sector.
   * A child with no fill of its own paints with this color.
   * It does not count as the child's own color, so a theme separator can still apply.
   */
  inheritedFill: string | undefined;
  /** Explicit chart fill. Includes the legacy default when no theme is active. */
  chartFill: string | undefined;
  /** The fill object of the chart `fill` prop, if it is one. */
  chartFillObject: RechartsFill | undefined;
  /** Explicit chart stroke. Includes the legacy default when no theme is active. */
  chartStroke: string | undefined;
  /** Separator width. An entry `strokeWidth` wins over this. */
  padding: number;
  themeStyles: SunburstThemeStyles | undefined;
  branchStyle: GraphicalItemStyle | undefined;
};

/**
 * SVG props from one data entry, without `id`, so that a data id cannot land on the sector.
 */
function entrySvgProps(entry: SunburstData): Partial<SectorProps> {
  const svgProps = omit(svgPropertiesNoEventsFromUnknownKeepCase(entry) ?? {}, "id", "className");
  const className = getEntryClassFromUnknown(entry);
  return className == null ? svgProps : { ...svgProps, class: className };
}

/**
 * Resolves the props of one sector.
 *
 * Every valid SVG prop on the data entry is applied, except `id`.
 * Entry props merge over the chart props: a value the entry leaves out comes from the chart.
 *
 * A color is a `fill` or `stroke` on the entry itself or on `<SunburstChart>`.
 * If either has one, the theme colors are not applied, but the other theme styles are. A fill inherited from the parent
 * does not count, so nested sectors of the same color keep the theme separator.
 * Without a theme, the chart's legacy defaults fill that role.
 */
function resolveSectorProps({
  entry,
  inheritedFill,
  chartFill,
  chartFillObject,
  chartStroke,
  padding,
  themeStyles,
  branchStyle,
}: SectorPropsInput): SectorProps {
  const hasExplicitColors = chartFill != null || chartStroke != null || hasOwnColors(entry);
  const entryFill = readEntryFill(entry);
  // Keep non-color theme fields such as fillOpacity and strokeDasharray.
  // getOwnStyles leaves out `active`, which is not a sector prop.
  const branchColorStyle = withFillColor(branchStyle);
  // Entry props win over the theme, then the resolved colors and separator width.
  const sharedProps: SectorProps = {
    ...(themeStyles == null
      ? undefined
      : getOwnStyles(hasExplicitColors ? withoutColors(branchColorStyle) : branchColorStyle)),
    ...entrySvgProps(entry),
    strokeWidth: readEntryStrokeWidth(entry) ?? padding,
  };

  /*
   * A fill object paints through its definition, in the color the sector has without it:
   * the entry's own fill object first, then the chart's, then the theme branch's.
   */
  if (themeStyles != null && !hasExplicitColors) {
    const branchFill = splitFill(branchStyle?.fill);
    const color = inheritedFill ?? branchFill.color;
    const definition =
      entryFill.fillObject?.definition ??
      chartFillObject?.definition ??
      branchFill.fillObject?.definition;
    return {
      ...sharedProps,
      fill: definition == null ? color : { color, definition },
      stroke: themeStyles.pageBackground ?? branchStyle?.stroke,
    };
  }

  const color = entryFill.color ?? inheritedFill ?? chartFill;
  const definition =
    entryFill.fillObject?.definition ??
    (entryFill.color == null ? chartFillObject?.definition : undefined);
  return {
    ...sharedProps,
    fill: definition == null ? color : { color, definition },
    stroke: readEntryStroke(entry) ?? chartStroke,
  };
}

type SunburstSector = {
  /** `[0]`, `[0]children[1]`, ... It identifies the sector in the tooltip state too. */
  tooltipIndex: string;
  node: SunburstNode;
  props: SectorProps;
};

interface DrawArcOptions {
  innerR: number;
  initialAngle: number;
  childColor?: string;
  /**
   * Theme style of the first-ring sector that this branch starts from.
   * Undefined for the first ring, and without a theme.
   */
  branchStyle?: GraphicalItemStyle;
  nestedActiveTooltipIndex?: string;
}

type SunburstLayout = {
  sectors: ReadonlyArray<SunburstSector>;
  /** Sector coordinates keyed by their tooltip index. */
  positions: ReadonlyMap<TooltipIndex, Coordinate>;
  tooltipDataChildren: ReadonlyArray<SunburstData> | undefined;
  labelListEntries: ReadonlyArray<PolarLabelListEntry>;
  labelThemes: ReadonlyArray<LabelTheme | undefined>;
};

type ChartSize = { width: number; height: number };

function computeSunburstLayout(
  props: ResolvedSunburstChartProps,
  { width, height }: ChartSize,
  themeStyles: SunburstThemeStyles | undefined,
): SunburstLayout {
  const { data, dataKey, padding, ringPadding, innerRadius, startAngle, endAngle, stroke } = props;
  const { color: chartFill, fillObject: chartFillObject } = splitFill(props.fill);
  const outerRadius = props.outerRadius ?? Math.min(width, height) / 2;
  const cx = props.cx ?? width / 2;
  const cy = props.cy ?? height / 2;

  const rScale = scaleLinear([0, toScaleInput(data[dataKey])], [0, endAngle - startAngle]);
  const thickness = (outerRadius - innerRadius) / getMaxDepthOf(data);
  const graphicalItems = themeStyles?.graphicalItems ?? [];

  const sectors: SunburstSector[] = [];
  const labelListEntries: PolarLabelListEntry[] = [];
  const labelThemes: Array<LabelTheme | undefined> = [];
  const positions = new Map<TooltipIndex, Coordinate>();

  // recursively add nodes for each data point and its children
  function drawArcs(
    childNodes: SunburstData[] | undefined,
    options: DrawArcOptions,
    depth: number = 1,
  ): SunburstData[] | undefined {
    const { innerR, initialAngle, childColor, nestedActiveTooltipIndex } = options;

    let currentAngle = initialAngle;

    if (!childNodes) {
      return undefined; // base case: no children of this node
    }

    return childNodes.map((d, i) => {
      const tooltipIndex =
        depth === 1 ? `[${i}]` : addToSunburstNodeIndex(i, nestedActiveTooltipIndex);
      const start = currentAngle;
      const end = start + rScale(toScaleInput(d[dataKey]));
      currentAngle = end;
      const branchStyle = options.branchStyle ?? graphicalItems[i % graphicalItems.length];
      const geometry = {
        cx,
        cy,
        innerRadius: innerR,
        outerRadius: innerR + thickness,
        startAngle: start,
        endAngle: end,
      };
      const sectorProps = resolveSectorProps({
        entry: d,
        inheritedFill: childColor,
        chartFill,
        chartFillObject,
        chartStroke: stroke,
        padding,
        themeStyles,
        branchStyle,
      });
      const fillColor = splitFill(sectorProps.fill).color;
      sectors.push({
        tooltipIndex,
        node: { ...d, tooltipIndex },
        props: { ...sectorProps, ...geometry },
      });
      labelListEntries.push({
        value: d[dataKey],
        payload: d,
        fill: fillColor,
        viewBox: { ...geometry, clockWise: false },
      });
      labelThemes.push(branchStyle?.label);

      const { x, y } = polarToCartesian(cx, cy, innerR + thickness / 2, start);
      positions.set(tooltipIndex, { x, y });

      const renderedChildren = drawArcs(
        d.children,
        {
          innerR: innerR + thickness + ringPadding,
          initialAngle: start,
          childColor: fillColor,
          branchStyle,
          nestedActiveTooltipIndex: tooltipIndex,
        },
        depth + 1,
      );
      /*
       * Tooltip reads the color of the entry from the data node.
       * Themed sectors take their color from the theme or from their parent, which the data node does not know,
       * so the tooltip gets a copy of the node with the rendered color.
       */
      return themeStyles == null ? d : { ...d, fill: fillColor, children: renderedChildren };
    });
  }

  const tooltipDataChildren = drawArcs(data.children, {
    innerR: innerRadius,
    initialAngle: startAngle,
  });

  return { sectors, positions, tooltipDataChildren, labelListEntries, labelThemes };
}

function SunburstChartContent(props: {
  chartProps: ResolvedSunburstChartProps;
  size: ChartSize;
  id: string;
}): JSX.Element {
  const store = useAppStore();
  const theme = useRechartsTheme();

  const layout = createMemo(() => {
    const activeTheme = theme();
    return computeSunburstLayout(
      props.chartProps,
      props.size,
      activeTheme == null
        ? undefined
        : {
            graphicalItems: activeTheme.graphicalItems,
            pageBackground: getEffectivePageBackground(activeTheme),
          },
    );
  });

  const getActivePayload = (node: SunburstNode) => ({
    activeIndex: node.tooltipIndex,
    activeDataKey: props.chartProps.dataKey,
    activeCoordinate: layout().positions.get(node.tooltipIndex),
    activeGraphicalItemId: props.id,
  });

  const handleMouseEnter = (node: SunburstNode, e: MouseEvent): void => {
    props.chartProps.onMouseEnter?.(node, e);
    store?.actions.tooltip.setActiveMouseOverItemIndex(getActivePayload(node));
  };

  const handleMouseLeave = (node: SunburstNode, e: MouseEvent): void => {
    props.chartProps.onMouseLeave?.(node, e);
    store?.actions.tooltip.mouseLeaveItem();
  };

  const handleClick = (node: SunburstNode): void => {
    props.chartProps.onClick?.(node);
    store?.actions.tooltip.setActiveClickItemIndex(getActivePayload(node));
  };

  const tooltipEntrySettings = createMemo<TooltipPayloadConfiguration>(() => {
    const { data, dataKey, nameKey, stroke } = props.chartProps;
    const fill = splitFill(props.chartProps.fill).color;
    return {
      dataDefinedOnItem: theme() == null ? data.children : layout().tooltipDataChildren,
      getPosition: (index) => layout().positions.get(index),
      // Sunburst does not support many of the properties as other charts do so there's plenty of defaults here
      settings: {
        stroke,
        strokeWidth: undefined,
        fill,
        nameKey,
        dataKey,
        // if there is a nameKey use it, otherwise make the name of the tooltip the dataKey itself
        name: nameKey ? undefined : dataKey,
        hide: false,
        type: undefined,
        color: fill,
        unit: "",
        graphicalItemId: props.id,
      },
    };
  });

  const labelListEntries = createMemo(() => layout().labelListEntries);
  const resolveLabelTheme = (index: number): LabelTheme | undefined => layout().labelThemes[index];

  return (
    <Surface width={props.size.width} height={props.size.height}>
      <PolarLabelListContextProvider value={labelListEntries}>
        <DataLabelThemeContextProvider value={resolveLabelTheme}>
          <DataLabelColorsContextProvider value={filledShapeLabelColors}>
            <Layer class={["recharts-sunburst", props.chartProps.class]}>
              <AllZIndexPortals isPanorama={false}>
                <For each={layout().sectors} keyed={(sector) => sector.tooltipIndex}>
                  {(sector) => (
                    <g>
                      <Sector
                        {...sector().props}
                        onClick={() => handleClick(sector().node)}
                        onMouseEnter={(e) => handleMouseEnter(sector().node, e)}
                        onMouseLeave={(e) => handleMouseLeave(sector().node, e)}
                      />
                    </g>
                  )}
                </For>
                <SunburstLabels
                  label={props.chartProps.label}
                  textOptions={props.chartProps.textOptions}
                />
              </AllZIndexPortals>
            </Layer>
            {props.chartProps.children}
          </DataLabelColorsContextProvider>
        </DataLabelThemeContextProvider>
      </PolarLabelListContextProvider>
      <SetTooltipEntrySettings tooltipEntrySettings={tooltipEntrySettings()} />
    </Surface>
  );
}

const SunburstChartImpl = (props: {
  chartProps: ResolvedSunburstChartProps;
  id: string;
}): JSX.Element => {
  const width = useChartWidth();
  const height = useChartHeight();
  const size = createMemo<ChartSize | undefined>(() => {
    const w = width();
    const h = height();
    return w != null && h != null ? { width: w, height: h } : undefined;
  });
  return (
    <Show when={size()}>
      {(s) => <SunburstChartContent chartProps={props.chartProps} size={s()} id={props.id} />}
    </Show>
  );
};

const sunburstPreloadedState: Partial<RechartsRootState> = {
  options: {
    chartName: "Sunburst",
    defaultTooltipEventType: "item",
    validateTooltipEventTypes: ["item"],
    tooltipPayloadSearcher: sunburstPayloadSearcher,
    eventEmitter: undefined,
  },
};

// Why is margin not a sunburst prop? No clue. Probably it should be
const defaultSunburstMargin: Margin = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The sunburst is a hierarchical chart, similar to a {@link Treemap}, plotted in polar coordinates.
 * Sunburst charts effectively convey the hierarchical relationships and proportions within each level.
 * It is easy to see all the middle layers in the hierarchy, which might get lost in other visualizations.
 * For some datasets, the radial layout may be more visually appealing and intuitive than a traditional {@link Treemap}.
 *
 * @consumes ResponsiveContainerContext
 * @provides TooltipEntrySettings
 * @public
 */
export const SunburstChart = (outsideProps: SunburstChartProps): JSX.Element => {
  const id = useUniqueId("recharts-sunburst", () => outsideProps.id);
  const theme = useRechartsTheme();
  const hasTheme = createMemo(() => theme() != null);
  const props = createMemo<ResolvedSunburstChartProps>(() =>
    hasTheme()
      ? resolveDefaultProps(outsideProps, themedSunburstDefaultProps)
      : resolveDefaultProps(outsideProps, sunburstDefaultProps),
  );
  return (
    <RechartsStoreProvider preloadedState={sunburstPreloadedState}>
      <ReportChartMargin margin={defaultSunburstMargin} />
      <ReportEventSettings
        throttleDelay={props().throttleDelay}
        throttledEvents={props().throttledEvents}
      />
      <RechartsWrapper
        class={props().class}
        width={props().width}
        height={props().height}
        responsive={props().responsive}
        style={props().style}
      >
        <SunburstChartImpl chartProps={props()} id={id} />
      </RechartsWrapper>
    </RechartsStoreProvider>
  );
};
