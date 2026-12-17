// Ported from recharts 3.11.3 src/chart/Treemap.tsx.
//
// A hierarchical chart: the squarified-treemap layout (computeNode rolls values up the tree, squarify packs
// each node's children into aspect-ratio-optimal rows) rendered as nested tiles.
//
// Solid deviations: `RegisterGraphicalItemId` -> `useUniqueId`; the `Array & { area }` row -> `{ items, area }`;
// the drill-down state is derived from the data, so it resets when the data or the layout props change;
// the element forms of `content`, `label` and `nestIndexContent` are not supported (no cloneElement);
import { type Accessor, createMemo, createSignal, For, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Surface } from "../container/Surface";
import { Layer } from "../container/Layer";
import { Rectangle, type RectangleProps } from "../shape/Rectangle";
import { Polygon } from "../shape/Polygon";
import { CSSTransitionAnimate, extractCssEasing } from "../animation/CSSTransitionAnimate";
import type { EasingInput } from "../animation/easing";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
  type ImplicitLabelListType,
  LabelList,
  LabelListFromLabelProp,
} from "../component/LabelList";
import { AllZIndexPortals } from "../zIndex/ZIndexPortal";
import { RechartsWrapper } from "./RechartsWrapper";
import { RechartsStoreProvider } from "../state/RechartsStoreProvider";
import { ReportChartMargin, useChartHeight, useChartWidth } from "../context/chartLayoutContext";
import { ReportEventSettings } from "../state/ReportEventSettings";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import { useAppStore } from "../state/hooks";
import { useUniqueId } from "../util/useUniqueId";
import { getValueByDataKey } from "../util/ChartUtils";
import { getStringSize } from "../util/DOMUtils";
import { isNan, noop } from "../util/DataUtils";
import { isPositiveNumber } from "../util/isWellBehavedNumber";
import { type RequiresDefaultProps, resolveDefaultProps } from "../util/resolveDefaultProps";
import {
  pickSvgPropertiesKeepCase,
  svgPropertiesNoEventsKeepCase,
} from "../util/svgPropertiesNoEvents";
import { COLOR_PANEL, DATA_ITEM_INDEX_ATTRIBUTE_NAME } from "../util/Constants";
import type { ChartOptions } from "../state/optionsSlice";
import type {
  TooltipIndex,
  TooltipPayloadConfiguration,
  TooltipPayloadSearcher,
} from "../state/tooltipSlice";
import type { RechartsRootState } from "../state/store";
import type {
  Coordinate,
  DataKey,
  EventThrottlingProps,
  Margin,
  MousePointer,
  Percent,
} from "../util/types";
import type { GraphicalItemStyle, TextStyles } from "../theme/RechartsTheme";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { hasOwnColors } from "../theme/dataEntryStyles";
import { getEffectivePageBackground } from "../theme/pageBackground";
import {
  type DataLabelColors,
  DataLabelColorsContextProvider,
  type DataLabelThemeResolver,
  DataLabelThemeContextProvider,
} from "../theme/labelTheme";
import type { RechartsFill } from "../fill/RechartsFill";
import { readEntryFill, splitFill } from "../fill/fillDefinitions";
import { getEntryClassFromUnknown } from "../util/getClassFromUnknown";

const NODE_VALUE_KEY = "value";
const NEST_INDEX_HEIGHT = 30;

// In 'nest' mode the breadcrumb strip steals 30px off the bottom of the drawing
// surface (recharts getTreemapRenderHeight).
const getTreemapRenderHeight = (height: number, type: "flat" | "nest"): number =>
  type === "nest" ? height - NEST_INDEX_HEIGHT : height;

export interface TreemapDataType {
  children?: ReadonlyArray<TreemapDataType>;
  [key: string]: unknown;
}

export interface TreemapNode {
  children: ReadonlyArray<TreemapNode> | null;
  value: number;
  depth: number;
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The `nameKey` value of the data entry: a string or a number, or `""` for any other value. */
  name: string | number;
  tooltipIndex: TooltipIndex;
  /** The parent of the node. Event handlers, `content` and the breadcrumb receive it. */
  root?: TreemapNode;
  [k: string]: unknown;
}

interface RectanglePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v != null;
const isArr = (v: unknown): v is ReadonlyArray<unknown> => Array.isArray(v);

const toNum = (v: unknown): number => (typeof v === "number" ? v : 0);

const isTreemapNode = (value: unknown): value is TreemapNode =>
  isObj(value) &&
  typeof value.x === "number" &&
  typeof value.y === "number" &&
  typeof value.width === "number" &&
  typeof value.height === "number";

export const addToTreemapNodeIndex = (
  i: number,
  soFar: TooltipIndex | undefined = "",
): TooltipIndex => `${soFar ?? ""}children[${i}]`;

// Resolves a Treemap tooltipIndex path (e.g. "children[0]children[1]") against the
// formatted root — replaces es-toolkit `get`.
const normalizeTreemapTooltipIndex = (activeIndex: TooltipIndex): TooltipIndex => {
  const indexStr = String(activeIndex);
  return /^\d+$/.test(indexStr) ? addToTreemapNodeIndex(Number(indexStr), "") : activeIndex;
};

export const treemapPayloadSearcher: TooltipPayloadSearcher = (
  data: unknown,
  activeIndex: TooltipIndex,
): unknown => {
  if (!data || !activeIndex) {
    return undefined;
  }
  const normalizedIndex = normalizeTreemapTooltipIndex(activeIndex);
  if (normalizedIndex == null) {
    return undefined;
  }
  const tokens = normalizedIndex.match(/children|\[\d+\]/g) ?? [];
  if (tokens.length === 0) {
    return undefined;
  }
  let cur: unknown = data;
  for (const t of tokens) {
    if (t === "children") {
      cur = isObj(cur) ? cur.children : undefined;
    } else {
      cur = isArr(cur) ? cur[Number(t.slice(1, -1))] : undefined;
    }
  }
  return cur;
};

// Rolls each node's value up from its leaves and assigns depth/index/name/tooltipIndex.
export const computeNode = ({
  depth,
  node,
  index,
  dataKey,
  nameKey,
  nestedActiveTooltipIndex,
}: {
  depth: number;
  // Raw data OR an already-computed node (nest drill-in recomputes from a TreemapNode).
  node: TreemapDataType | TreemapNode;
  index: number;
  dataKey: DataKey<unknown>;
  nameKey: DataKey<unknown>;
  nestedActiveTooltipIndex: TooltipIndex | undefined;
}): TreemapNode => {
  const currentTooltipIndex =
    depth === 0 ? "" : addToTreemapNodeIndex(index, nestedActiveTooltipIndex);
  const children: ReadonlyArray<TreemapDataType | TreemapNode> | null | undefined = node.children;
  const computedChildren =
    children && children.length > 0
      ? children.map((child, i) =>
          computeNode({
            depth: depth + 1,
            node: child,
            index: i,
            dataKey,
            nameKey,
            nestedActiveTooltipIndex: currentTooltipIndex,
          }),
        )
      : null;
  let nodeValue: number;
  if (computedChildren && computedChildren.length > 0) {
    nodeValue = computedChildren.reduce((result, child) => result + child.value, 0);
  } else {
    const numericValue = toNum(node[String(dataKey)]);
    nodeValue = isNan(numericValue) || numericValue <= 0 ? 0 : numericValue;
  }
  const nameRaw = getValueByDataKey(node, nameKey, "");
  return {
    ...node,
    x: toNum(node.x),
    y: toNum(node.y),
    width: toNum(node.width),
    height: toNum(node.height),
    children: computedChildren,
    // The data value as it is, as in recharts: a numeric name stays a number (keys stringify it).
    name: typeof nameRaw === "string" || typeof nameRaw === "number" ? nameRaw : "",
    value: nodeValue,
    depth,
    index,
    tooltipIndex: currentTooltipIndex,
  };
};

const filterRect = (node: TreemapNode): RectanglePosition => ({
  x: node.x,
  y: node.y,
  width: node.width,
  height: node.height,
});

const insetRect = (rect: RectanglePosition, nodeInset: number): RectanglePosition => {
  if (!Number.isFinite(nodeInset) || nodeInset <= 0) {
    return rect;
  }
  const pad = Math.min(nodeInset, rect.width / 2, rect.height / 2);
  return {
    x: rect.x + pad,
    y: rect.y + pad,
    width: Math.max(rect.width - pad * 2, 0),
    height: Math.max(rect.height - pad * 2, 0),
  };
};

type TreemapNodeWithArea = TreemapNode & { area: number };
// recharts hangs a static `.area` off the row array; here a plain object instead.
interface Row {
  items: TreemapNodeWithArea[];
  area: number;
}

const applyGapToChildren = (
  children: ReadonlyArray<TreemapNodeWithArea>,
  parentRect: RectanglePosition,
  nodeGap: number,
): ReadonlyArray<TreemapNodeWithArea> => {
  if (!Number.isFinite(nodeGap) || nodeGap <= 0) {
    return children;
  }
  const halfGap = nodeGap / 2;
  const parentRight = parentRect.x + parentRect.width;
  const parentBottom = parentRect.y + parentRect.height;
  return children.map((child) => {
    const childRight = child.x + child.width;
    const childBottom = child.y + child.height;
    const leftInset = child.x > parentRect.x ? halfGap : 0;
    const rightInset = childRight < parentRight ? halfGap : 0;
    const topInset = child.y > parentRect.y ? halfGap : 0;
    const bottomInset = childBottom < parentBottom ? halfGap : 0;
    return {
      ...child,
      x: child.x + leftInset,
      y: child.y + topInset,
      width: Math.max(child.width - leftInset - rightInset, 0),
      height: Math.max(child.height - topInset - bottomInset, 0),
    };
  });
};

const getAreaOfChildren = (
  children: ReadonlyArray<TreemapNode>,
  areaValueRatio: number,
): TreemapNodeWithArea[] => {
  const ratio = areaValueRatio < 0 ? 0 : areaValueRatio;
  return children.map((child) => {
    const area = child[NODE_VALUE_KEY] * ratio;
    return { ...child, area: isNan(area) || area <= 0 ? 0 : area };
  });
};

const getWorstScore = (row: Row, parentSize: number, aspectRatio: number): number => {
  const parentArea = parentSize * parentSize;
  const rowArea = row.area * row.area;
  const { min, max } = row.items.reduce(
    (result, child) => ({
      min: Math.min(result.min, child.area),
      max: Math.max(result.max, child.area),
    }),
    { min: Infinity, max: 0 },
  );
  return rowArea
    ? Math.max(
        (parentArea * max * aspectRatio) / rowArea,
        rowArea / (parentArea * min * aspectRatio),
      )
    : Infinity;
};

const horizontalPosition = (
  row: Row,
  parentSize: number,
  parentRect: RectanglePosition,
  isFlush: boolean,
): RectanglePosition => {
  let rowHeight = parentSize ? Math.round(row.area / parentSize) : 0;
  if (isFlush || rowHeight > parentRect.height) {
    rowHeight = parentRect.height;
  }
  let curX = parentRect.x;
  let last: TreemapNodeWithArea | undefined;
  for (const child of row.items) {
    child.x = curX;
    child.y = parentRect.y;
    child.height = rowHeight;
    child.width = Math.min(
      rowHeight ? Math.round(child.area / rowHeight) : 0,
      parentRect.x + parentRect.width - curX,
    );
    curX += child.width;
    last = child;
  }
  if (last != null) {
    last.width += parentRect.x + parentRect.width - curX;
  }
  return { ...parentRect, y: parentRect.y + rowHeight, height: parentRect.height - rowHeight };
};

const verticalPosition = (
  row: Row,
  parentSize: number,
  parentRect: RectanglePosition,
  isFlush: boolean,
): RectanglePosition => {
  let rowWidth = parentSize ? Math.round(row.area / parentSize) : 0;
  if (isFlush || rowWidth > parentRect.width) {
    rowWidth = parentRect.width;
  }
  let curY = parentRect.y;
  let last: TreemapNodeWithArea | undefined;
  for (const child of row.items) {
    child.x = parentRect.x;
    child.y = curY;
    child.width = rowWidth;
    child.height = Math.min(
      rowWidth ? Math.round(child.area / rowWidth) : 0,
      parentRect.y + parentRect.height - curY,
    );
    curY += child.height;
    last = child;
  }
  if (last != null) {
    last.height += parentRect.y + parentRect.height - curY;
  }
  return { ...parentRect, x: parentRect.x + rowWidth, width: parentRect.width - rowWidth };
};

const position = (
  row: Row,
  parentSize: number,
  parentRect: RectanglePosition,
  isFlush: boolean,
): RectanglePosition =>
  parentSize === parentRect.width
    ? horizontalPosition(row, parentSize, parentRect, isFlush)
    : verticalPosition(row, parentSize, parentRect, isFlush);

// Recursively arranges a node's children into squarified rows.
const squarify = (
  node: TreemapNode,
  aspectRatio: number,
  nodeInset: number,
  nodeGap: number,
): TreemapNode => {
  const children = node.children;
  if (!children || children.length === 0) {
    return node;
  }
  const layoutRect = insetRect(filterRect(node), nodeInset);
  let rect: RectanglePosition = layoutRect;
  const row: Row = { items: [], area: 0 };
  let best = Infinity;
  let size = Math.min(rect.width, rect.height);
  const scaleChildren = getAreaOfChildren(
    children,
    (rect.width * rect.height) / node[NODE_VALUE_KEY],
  );
  const tempChildren = scaleChildren.slice();

  while (tempChildren.length > 0) {
    const child = tempChildren[0];
    if (child == null) {
      break;
    }
    row.items.push(child);
    row.area += child.area;
    const score = getWorstScore(row, size, aspectRatio);
    if (score <= best) {
      tempChildren.shift();
      best = score;
    } else {
      row.area -= row.items.pop()?.area ?? 0;
      rect = position(row, size, rect, false);
      size = Math.min(rect.width, rect.height);
      row.items.length = 0;
      row.area = 0;
      best = Infinity;
    }
  }
  if (row.items.length > 0) {
    rect = position(row, size, rect, true);
    row.items.length = 0;
    row.area = 0;
  }

  const childrenWithGaps = applyGapToChildren(scaleChildren, layoutRect, nodeGap);
  return {
    ...node,
    children: childrenWithGaps.map((c) => squarify(c, aspectRatio, nodeInset, nodeGap)),
  };
};

/**
 * Draws one tile. The port supports the function form only.
 * @public
 */
export type TreemapContentType = (node: TreemapNode) => JSX.Element;

export interface TreemapProps extends EventThrottlingProps {
  /**
   * The width of chart container.
   * Can be a number or a percent string like "100%".
   */
  width?: number | Percent;
  /**
   * The height of chart container.
   * Can be a number or a percent string like "100%".
   */
  height?: number | Percent;
  /**
   * The source data. Each element should be an object.
   * The properties of each object represent the values of different data dimensions.
   *
   * Use the `dataKey` prop to specify which properties to use.
   *
   * If the `children` property is present on an element, it will be treated as a nested treemap.
   */
  data?: ReadonlyArray<TreemapDataType>;
  /**
   * @deprecated unused prop, doesn't do anything
   */
  animationId?: number;
  style?: JSX.CSSProperties;
  /**
   * The treemap will try to keep every single rectangle's aspect ratio near the aspectRatio given.
   * @default 1.618033988749895
   */
  aspectRatio?: number;
  /**
   * The inset between a parent node and its child nodes.
   *
   * Insets a parent node's available area before laying out its children.
   * This creates space between a parent boundary and its child nodes.
   * @default 0
   * @since 3.9
   */
  nodeInset?: number;
  /**
   * The gap between the nodes.
   *
   * Adds spacing between sibling nodes at the same depth level.
   * This does not inset children from their parent boundary.
   * @default 0
   * @since 3.9
   */
  nodeGap?: number;
  /**
   * If set to a function, the function will be called to render the content of every tile.
   * Return an SVG element, such as `<text>` or `<g>`.
   */
  content?: TreemapContentType;
  /**
   * Renders one label for each tile, through the shared LabelList.
   * Options:
   * - `true` or undefined: renders the node names on the tiles where they fit;
   * - `false`: no labels are rendered;
   * - object: the props of LabelList component;
   * - function: a render function of custom label.
   *
   * `<LabelList>` children render in addition to these labels. Set `label={false}` to show only the children.
   * The node names are not drawn when `content` renders the tiles.
   */
  label?: ImplicitLabelListType;
  /**
   * The fill of the tiles: a color, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. A node in the data can set its own `fill` the same way.
   * If the fill object has no `color`, the definition gets the color the tile would have without it.
   *
   * @example <Treemap fill={{ definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  stroke?: string;
  class?: string;
  /**
   * Name represents each sector in the tooltip.
   * This allows you to extract the name from the data:
   *
   * - `string`: the name of the field in the data object;
   * - `number`: the index of the field in the data;
   * - `function`: a function that receives the data object and returns the name.
   *
   * @defaultValue 'name'
   */
  nameKey?: DataKey<unknown>;
  /**
   * Decides how to extract the value of this Treemap from the data:
   * - `string`: the name of the field in the data object;
   * - `number`: the index of the field in the data;
   * - `function`: a function that receives the data object and returns the value of this Treemap.
   *
   * @defaultValue 'value'
   */
  dataKey?: DataKey<unknown>;
  children?: JSX.Element;
  /**
   * The type of treemap to render.
   *
   * - 'flat': Renders the entire treemap at once, with all leaf nodes visible.
   * - 'nest': Renders an interactive, nested treemap. Clicking on a parent node will "zoom in" to show its children,
   *   and a breadcrumb navigation will be displayed to allow navigating back up the hierarchy.
   *
   * @default 'flat'
   */
  type?: "flat" | "nest";
  colorPanel?: ReadonlyArray<string>;
  /** Custom breadcrumb content for the nest mode (function form). */
  nestIndexContent?: (item: TreemapNode, i: number) => JSX.Element;
  /**
   * The customized event handler of animation start
   */
  onAnimationStart?: () => void;
  /**
   * The customized event handler of animation end
   */
  onAnimationEnd?: () => void;
  onMouseEnter?: (node: TreemapNode, e: MousePointer) => void;
  onMouseLeave?: (node: TreemapNode, e: MousePointer) => void;
  onClick?: (node: TreemapNode) => void;
  /**
   * If set false, animation of treemap will be disabled.
   * If set "auto", the animation will be disabled in SSR and will respect the user's prefers-reduced-motion system preference for accessibility.
   * @default 'auto'
   */
  isAnimationActive?: boolean | "auto";
  isUpdateAnimationActive?: boolean | "auto";
  /**
   * Specifies when the animation should begin, the unit of this option is ms.
   * @default 0
   */
  animationBegin?: number;
  /**
   * Specifies the duration of animation, the unit of this option is ms.
   * @default 1500
   */
  animationDuration?: number;
  /**
   * The type of easing function.
   * @default 'linear'
   */
  animationEasing?: EasingInput;
  id?: string;
}

export const treemapDefaultProps = {
  dataKey: "value",
  nameKey: "name",
  aspectRatio: 0.5 * (1 + Math.sqrt(5)),
  nodeInset: 0,
  nodeGap: 0,
  type: "flat",
  isAnimationActive: "auto",
  isUpdateAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 1500,
  animationEasing: "linear",
} as const satisfies Partial<TreemapProps>;

type ResolvedTreemapProps = RequiresDefaultProps<TreemapProps, typeof treemapDefaultProps>;

const treemapOptions: ChartOptions = {
  chartName: "Treemap",
  defaultTooltipEventType: "item",
  validateTooltipEventTypes: ["item"],
  tooltipPayloadSearcher: treemapPayloadSearcher,
  eventEmitter: undefined,
};

const zeroMargin: Margin = { top: 0, right: 0, bottom: 0, left: 0 };

type GraphicalItems = ReadonlyArray<GraphicalItemStyle> | undefined;

type TileStyles = {
  fill: string | undefined;
  stroke: string | undefined;
};

/**
 * Nested tiles are painted clear so the colored depth-1 branch shows through.
 * Tooltip text cannot use this value: it would be invisible.
 */
const TRANSPARENT_NESTED_TILE_FILL = "rgba(255,255,255,0)";

/**
 * Resolves the default styles of a single tile.
 * Explicit props and styles defined in data are applied later, on top of these.
 */
function getTileStyles({
  depth,
  index,
  nodeHasOwnColors,
  branchIndex,
  colorPanel,
  graphicalItems,
  pageBackground,
}: {
  depth: number;
  index: number;
  /** True if the data node or the Treemap props define their own colors. Such nodes ignore the theme colors. */
  nodeHasOwnColors: boolean;
  /** Index of the top-level tile that this node belongs to. Undefined for the root node. */
  branchIndex: number | undefined;
  colorPanel: ReadonlyArray<string> | undefined;
  /** Undefined when there is no theme at all, which is when the legacy styles apply. */
  graphicalItems: GraphicalItems;
  /** The color behind the chart, used for the tile outlines. */
  pageBackground: string | undefined;
}): TileStyles {
  const colors = colorPanel || COLOR_PANEL;
  const legacyFill = depth < 2 ? colors[index % colors.length] : TRANSPARENT_NESTED_TILE_FILL;
  if (graphicalItems == null) {
    return { fill: legacyFill, stroke: "#fff" };
  }
  const fillFromColorPanel = colorPanel == null ? undefined : legacyFill;
  if (nodeHasOwnColors) {
    /*
     * A node that brings its own colors in data, or in the Treemap props, ignores the theme colors,
     * so that its colors are not mixed with the theme colors. The theme only gives tiles their colors.
     */
    return { fill: fillFromColorPanel, stroke: undefined };
  }
  if (branchIndex == null) {
    /*
     * The root node spans the whole chart, below all the other tiles.
     * Leaving it unpainted lets nodeGap and nodeInset show the chart background.
     */
    return { fill: fillFromColorPanel ?? "none", stroke: "none" };
  }
  /*
   * Top-level siblings get different colors, and nested tiles inherit the color of their branch.
   * Tiles of the same color are then told apart by their outline.
   * The outline has the color of the background, so that the tiles appear separated by gaps,
   * and every tile edge has the same contrast as the tile fill against the background.
   */
  const branchStyle = graphicalItems[branchIndex % graphicalItems.length];
  return {
    fill: fillFromColorPanel ?? splitFill(branchStyle?.fill).color,
    stroke: pageBackground ?? branchStyle?.stroke,
  };
}

/**
 * One label-list entry per tile: the tile rectangle is the viewBox and the node name is the value.
 */
interface TreemapLabelListEntry extends CartesianLabelListEntry {
  payload: TreemapNode;
  /**
   * Index of the top-level tile that this node belongs to. The theme label style is picked by this index,
   * the same way as the tile color.
   */
  branchIndex: number;
  /**
   * True if the node or the Treemap props define their own colors, which turns off the theme.
   */
  ignoresTheme: boolean;
  tileStroke: string | undefined;
  /**
   * Ties the label to its tile in the DOM, the same way as the tile rectangle.
   */
  "data-recharts-item-index": TooltipIndex;
}

/**
 * Provides the label entries and the label theme of the tiles, the same way as Pie, Funnel and Sankey do.
 */
function TreemapLabelListProvider(props: {
  entries: ReadonlyArray<TreemapLabelListEntry>;
  graphicalItems: GraphicalItems;
  children: JSX.Element;
}): JSX.Element {
  const resolveLabelTheme: DataLabelThemeResolver = (index) => {
    const entry = props.entries[index];
    const { graphicalItems } = props;
    if (
      entry == null ||
      entry.ignoresTheme ||
      graphicalItems == null ||
      graphicalItems.length === 0
    ) {
      return undefined;
    }
    return graphicalItems[entry.branchIndex % graphicalItems.length]?.label;
  };
  const colors: DataLabelColors = {
    hasFilledShapes: true,
    getShapeColors: (index) => ({
      fill: props.entries[index]?.fill,
      stroke: props.entries[index]?.tileStroke,
    }),
  };
  const entries = (): ReadonlyArray<TreemapLabelListEntry> => props.entries;

  return (
    <DataLabelThemeContextProvider value={resolveLabelTheme}>
      <DataLabelColorsContextProvider value={colors}>
        <CartesianLabelListContextProvider value={entries}>
          {props.children}
        </CartesianLabelListContextProvider>
      </DataLabelColorsContextProvider>
    </DataLabelThemeContextProvider>
  );
}

/**
 * The node name fits in the tile, with the same rule the previous built-in label used.
 */
function isDefaultLabelVisible(entry: TreemapLabelListEntry): boolean {
  const { width, height, name } = entry.payload;
  if (width <= 20 || height <= 20) {
    return false;
  }
  const size = getStringSize(name);
  return size.width < width && size.height < height;
}

/**
 * The default node name of one tile.
 * It renders inline (zIndex 0) in the layer of its tile, so it keeps the paint order, the animation and the events of the tile.
 * It does not take pointer events, so hover, click and touch reach the tile underneath.
 */
function TreemapDefaultLabel(props: {
  entry: TreemapLabelListEntry;
  graphicalItems: GraphicalItems;
  typography: TextStyles | undefined;
}): JSX.Element {
  const entries = createMemo(() => [props.entry]);
  const fill = (): string | undefined => {
    if (props.graphicalItems != null && props.graphicalItems.length > 0) {
      return undefined;
    }
    const color = props.typography?.fill ?? props.typography?.color ?? "#000";
    return typeof color === "string" ? color : undefined;
  };
  return (
    <TreemapLabelListProvider entries={entries()} graphicalItems={props.graphicalItems}>
      <LabelList
        zIndex={0}
        position="insideLeft"
        offset={8}
        fontSize={props.typography?.["font-size"] ?? 14}
        fill={fill()}
        pointerEvents="none"
      />
    </TreemapLabelListProvider>
  );
}

type TreemapTooltipNode = {
  depth: number;
  index: number;
  tooltipIndex: TooltipIndex;
  [key: string]: unknown;
};

type TreemapTooltipColorSource = {
  /**
   * Explicit `<Treemap fill>`. This is not the theme fallback: a theme color is chosen per node.
   */
  fill: string | undefined;
  stroke: string | undefined;
  colorPanel: ReadonlyArray<string> | undefined;
  graphicalItems: GraphicalItems;
};

function isTreemapTooltipNode(value: unknown): value is TreemapTooltipNode {
  return (
    isObj(value) &&
    typeof value.depth === "number" &&
    typeof value.index === "number" &&
    (typeof value.tooltipIndex === "string" || value.tooltipIndex === null)
  );
}

/**
 * Top-level tile index this node belongs to. Nested nodes inherit that branch, the same way the tiles do.
 */
function getBranchIndex(
  tooltipIndex: TooltipIndex,
  depth: number,
  index: number,
): number | undefined {
  if (depth < 1) {
    return undefined;
  }
  if (tooltipIndex == null || tooltipIndex === "") {
    return depth === 1 ? index : undefined;
  }
  const rawIndex = /^children\[(\d+)\]/.exec(tooltipIndex)?.[1];
  return rawIndex == null ? undefined : Number(rawIndex);
}

/**
 * Fill of the painted depth-1 tile this node belongs to.
 * A nested tile is drawn transparent over that ancestor, so this is the color the user sees.
 * An explicit color panel wins. With no color panel, the theme's branch fill does,
 * and the built-in panel covers a chart that has neither.
 */
function getVisibleBranchFill(
  branchIndex: number,
  source: TreemapTooltipColorSource,
): string | undefined {
  const { graphicalItems } = source;
  if (source.colorPanel == null && graphicalItems != null && graphicalItems.length > 0) {
    const themeFill = splitFill(graphicalItems[branchIndex % graphicalItems.length]?.fill).color;
    if (themeFill != null) {
      return themeFill;
    }
  }
  const colors = source.colorPanel || COLOR_PANEL;
  return colors.length === 0 ? undefined : colors[branchIndex % colors.length];
}

/**
 * The fill the default rectangle is painted with.
 * A data `fill` wins, then the Treemap `fill`, then the color panel or the theme.
 * A nested tile's own fill is transparent, so the tooltip uses the visible ancestor color instead.
 */
function getRenderedTreemapFill(
  node: TreemapTooltipNode,
  source: TreemapTooltipColorSource,
): string | undefined {
  const explicitFill = readEntryFill(node).color ?? source.fill;
  if (explicitFill != null) {
    return explicitFill;
  }
  const branchIndex = getBranchIndex(node.tooltipIndex, node.depth, node.index);
  const renderedFill = getTileStyles({
    depth: node.depth,
    index: node.index,
    nodeHasOwnColors: hasOwnColors(node) || hasOwnColors(source),
    branchIndex,
    colorPanel: source.colorPanel,
    graphicalItems: source.graphicalItems,
    pageBackground: undefined,
  }).fill;
  if (renderedFill === TRANSPARENT_NESTED_TILE_FILL && branchIndex != null) {
    const visibleFill = getVisibleBranchFill(branchIndex, source);
    return visibleFill === TRANSPARENT_NESTED_TILE_FILL ? undefined : visibleFill;
  }
  return renderedFill;
}

/**
 * Tooltip swatch for the active node.
 * When no fill was resolved (a stroke-only node under a theme, which renders with the SVG default),
 * it falls back to the datum `color` / `fill` / `stroke`.
 */
function getTreemapTooltipColor(
  entry: unknown,
  source: TreemapTooltipColorSource,
): string | undefined {
  if (!isTreemapTooltipNode(entry)) {
    return undefined;
  }
  return (
    getRenderedTreemapFill(entry, source) ??
    [entry.color, entry.fill, entry.stroke].find((color) => typeof color === "string")
  );
}

/**
 * Everything the tiles share. Every function tracks what it reads.
 */
type TreemapContext = {
  getId: () => string;
  getProps: () => ResolvedTreemapProps;
  /** SVG props of the chart that every tile inherits. */
  chartAttributes: Accessor<Record<string, unknown>>;
  hasOwnColors: Accessor<boolean>;
  graphicalItems: Accessor<GraphicalItems>;
  pageBackground: Accessor<string | undefined>;
  typography: Accessor<TextStyles | undefined>;
  onNestClick: (node: TreemapNode) => void;
};

/**
 * A tile and what it draws, as recharts' `renderNode` computes it (Treemap.tsx:1435-1474). The whole tree is
 * built in one memo, so each tile reads only its own.
 */
type TreemapNodeViewData = {
  node: TreemapNode;
  /** The parent of the node; the root is its own. */
  root: TreemapNode;
  /** The SVG props of the chart, then the node. */
  nodeProps: TreemapNode;
  /** The default label of the tile, if it has one. */
  label: TreemapLabelListEntry | undefined;
  branchIndex: number | undefined;
  /** The children that render: the nest mode draws one level only. */
  children: ReadonlyArray<TreemapNodeViewData>;
};

type TileEvents = {
  onMouseEnter: () => void;
  onClick: () => void;
};

function TreemapTile(props: {
  context: TreemapContext;
  nodeProps: TreemapNode;
  nodeHasOwnColors: boolean;
  branchIndex: number | undefined;
  events: TileEvents;
}): JSX.Element {
  const rectangleProps = createMemo<RectangleProps>(() => {
    const { context, nodeProps, nodeHasOwnColors, branchIndex } = props;
    const graphicalItems = context.graphicalItems();
    const { fill, stroke } = getTileStyles({
      depth: nodeProps.depth,
      index: nodeProps.index,
      nodeHasOwnColors,
      branchIndex,
      colorPanel: context.getProps().colorPanel,
      graphicalItems,
      pageBackground: context.pageBackground(),
    });
    /*
     * A fill object from the node, from the Treemap, or from the theme branch paints through its definition,
     * in the color the tile has without it.
     */
    const nodeFill = readEntryFill(nodeProps);
    const branchDefinition =
      !nodeHasOwnColors &&
      branchIndex != null &&
      graphicalItems != null &&
      graphicalItems.length > 0
        ? splitFill(graphicalItems[branchIndex % graphicalItems.length]?.fill).fillObject
            ?.definition
        : undefined;
    const definition = nodeFill.fillObject?.definition ?? branchDefinition;
    // A data entry may spell its class `className`, as in recharts.
    const className = getEntryClassFromUnknown(nodeProps);
    return {
      fill,
      stroke,
      ...svgPropertiesNoEventsKeepCase(omit(nodeProps, "children", "id", "class", "className")),
      ...(typeof className === "string" ? { class: className } : undefined),
      ...(definition == null ? undefined : { fill: { color: nodeFill.color ?? fill, definition } }),
      [DATA_ITEM_INDEX_ATTRIBUTE_NAME]: nodeProps.tooltipIndex,
    };
  });
  const hasArrow = (): boolean =>
    props.nodeProps.width > 10 &&
    props.nodeProps.height > 10 &&
    props.nodeProps.children != null &&
    props.context.getProps().type === "nest" &&
    props.nodeProps.depth > 0;

  return (
    <g>
      <Rectangle {...rectangleProps()} {...props.events} />
      <Show when={hasArrow()}>
        <TreemapNestArrow
          x={props.nodeProps.x}
          y={props.nodeProps.y}
          height={props.nodeProps.height}
        />
      </Show>
    </g>
  );
}

/**
 * The small arrow at the left edge of a parent tile in nest mode.
 */
function TreemapNestArrow(props: { x: number; y: number; height: number }): JSX.Element {
  const points = createMemo<ReadonlyArray<Coordinate>>(() => [
    { x: props.x + 2, y: props.y + props.height / 2 },
    { x: props.x + 6, y: props.y + props.height / 2 + 3 },
    { x: props.x + 2, y: props.y + props.height / 2 + 6 },
  ]);
  return <Polygon points={points()} />;
}

/**
 * A node, and below it in the same layer, its children. The nest mode draws one level only.
 */
function TreemapNodeView(props: {
  context: TreemapContext;
  view: TreemapNodeViewData;
}): JSX.Element {
  const store = useAppStore();
  const chartProps = (): ResolvedTreemapProps => props.context.getProps();
  const node = (): TreemapNode => props.view.node;
  const nodeProps = (): TreemapNode => props.view.nodeProps;
  const contentProps = createMemo<TreemapNode>(() => ({
    ...nodeProps(),
    isAnimationActive: chartProps().isAnimationActive,
    isUpdateAnimationActive: !chartProps().isUpdateAnimationActive,
  }));
  const nodeHasOwnColors = (): boolean => hasOwnColors(node()) || props.context.hasOwnColors();
  const firesUserEvents = (): boolean =>
    chartProps().type === "nest" || !node().children || node().children?.length === 0;

  const getActivePayload = () => ({
    activeIndex: node().tooltipIndex,
    activeDataKey: chartProps().dataKey,
    activeCoordinate: getNodeCenter(node()),
    activeGraphicalItemId: props.context.getId(),
  });
  // Nothing on mouse leave: the tooltip hides when the pointer leaves the whole chart.
  const tileEvents: TileEvents = {
    onMouseEnter: () => {
      store?.actions.tooltip.setActiveMouseOverItemIndex(getActivePayload());
    },
    onClick: () => {
      store?.actions.tooltip.setActiveClickItemIndex(getActivePayload());
    },
  };
  const onMouseEnter = (e: MousePointer): void => {
    if (firesUserEvents()) {
      chartProps().onMouseEnter?.(nodeProps(), e);
    }
  };
  const onMouseLeave = (e: MousePointer): void => {
    if (firesUserEvents()) {
      chartProps().onMouseLeave?.(nodeProps(), e);
    }
  };
  const onClick = (): void => {
    const node = nodeProps();
    const shouldFire = firesUserEvents();
    if (chartProps().type === "nest" && node.depth > 0) {
      props.context.onNestClick(node);
      // As in recharts, the click handler of the nest mode calls the user's `onClick` too, so it runs twice.
      chartProps().onClick?.(node);
    }
    if (shouldFire) {
      chartProps().onClick?.(node);
    }
  };

  return (
    <Layer class={`recharts-treemap-depth-${node().depth}`}>
      <CSSTransitionAnimate
        animationId={`treemap-${node().tooltipIndex}`}
        from={`translate(${-node().x - node().width}px, 0px)`}
        to="translate(0, 0)"
        attributeName="transform"
        begin={chartProps().animationBegin}
        easing={extractCssEasing(chartProps().animationEasing)}
        isActive={chartProps().isAnimationActive}
        duration={chartProps().animationDuration}
        onAnimationStart={chartProps().onAnimationStart}
        onAnimationEnd={chartProps().onAnimationEnd}
        renderStable={(style) => (
          <Layer
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            onClick={onClick}
            style={{ ...style(), "transform-origin": `${node().x}px ${node().y}px` }}
          >
            <Show
              when={chartProps().content}
              fallback={
                <TreemapTile
                  context={props.context}
                  nodeProps={contentProps()}
                  nodeHasOwnColors={nodeHasOwnColors()}
                  branchIndex={props.view.branchIndex}
                  events={tileEvents}
                />
              }
            >
              {(content) => (
                // The content does not have the handlers, and `mouseenter` does not bubble, but `mousemove` does.
                <Layer {...tileEvents} onMouseMove={tileEvents.onMouseEnter}>
                  {content()(contentProps())}
                </Layer>
              )}
            </Show>
            <Show when={props.view.label}>
              {(entry) => (
                <TreemapDefaultLabel
                  entry={entry()}
                  graphicalItems={props.context.graphicalItems()}
                  typography={props.context.typography()}
                />
              )}
            </Show>
          </Layer>
        )}
      />
      {/* Keyed as recharts keys the tiles: `recharts-treemap-node-${x}-${y}-${name}`. */}
      <For each={props.view.children} keyed={(child) => getNodeKey(child.node)}>
        {(child) => <TreemapNodeView context={props.context} view={child()} />}
      </For>
    </Layer>
  );
}

const getNodeKey = (node: TreemapNode): string => `${node.x}-${node.y}-${node.name}`;

const getNodeCenter = (node: TreemapNode): Coordinate => ({
  x: node.x + node.width / 2,
  y: node.y + node.height / 2,
});

/**
 * One entry per rendered tile, without the root.
 * In the nest mode, only the children of the current root are rendered, so only they get labels.
 */
function getLabelListEntries(
  formatRoot: TreemapNode | undefined,
  context: Omit<TreemapContext, "onNestClick">,
): ReadonlyArray<TreemapLabelListEntry> {
  const entries: TreemapLabelListEntry[] = [];
  const { colorPanel, type } = context.getProps();
  const chartAttributes = context.chartAttributes();
  const graphicalItems = context.graphicalItems();
  const pageBackground = context.pageBackground();
  const chartHasOwnColors = context.hasOwnColors();

  const visitNode = (node: TreemapNode, branchIndex: number): void => {
    const nodeProps: Record<string, unknown> = { ...chartAttributes, ...node };
    const nodeHasOwnColors = chartHasOwnColors || hasOwnColors(node);
    const tileStyles = getTileStyles({
      depth: node.depth,
      index: node.index,
      nodeHasOwnColors,
      branchIndex,
      colorPanel,
      graphicalItems,
      pageBackground,
    });
    // the label is drawn on top of the color the tile is drawn with
    const style = isObj(nodeProps.style) ? nodeProps.style : undefined;
    const fill = style?.fill ?? readEntryFill(nodeProps).color ?? tileStyles.fill;
    const stroke = style?.stroke ?? ("stroke" in nodeProps ? nodeProps.stroke : tileStyles.stroke);
    const viewBox = { ...filterRect(node), upperWidth: node.width, lowerWidth: node.width };

    entries.push({
      ...viewBox,
      viewBox,
      value: node.name,
      payload: node,
      fill: typeof fill === "string" ? fill : undefined,
      tileStroke: typeof stroke === "string" ? stroke : undefined,
      branchIndex,
      ignoresTheme: nodeHasOwnColors,
      "data-recharts-item-index": node.tooltipIndex,
    });

    if (type !== "nest") {
      node.children?.forEach((child) => visitNode(child, branchIndex));
    }
  };

  formatRoot?.children?.forEach((node) => visitNode(node, node.index));
  return entries;
}

const TreemapImpl = (props: { chartProps: ResolvedTreemapProps; id: string }): JSX.Element => {
  const store = useAppStore();
  const width = useChartWidth();
  const height = useChartHeight();
  const theme = useRechartsTheme();

  const size = createMemo<{ width: number; height: number } | undefined>(() => {
    const w = width();
    const h = height();
    return isPositiveNumber(w) && isPositiveNumber(h)
      ? { width: w, height: getTreemapRenderHeight(h, props.chartProps.type) }
      : undefined;
  });

  // `computeNode` gives the root the size of the chart, also after drilling down to one of its nodes.
  const computeRoot = (
    node: TreemapDataType | TreemapNode,
    chartSize: { width: number; height: number },
  ): TreemapNode =>
    computeNode({
      depth: 0,
      node: { ...node, x: 0, y: 0, ...chartSize },
      index: 0,
      dataKey: props.chartProps.dataKey,
      nameKey: props.chartProps.nameKey,
      nestedActiveTooltipIndex: undefined,
    });

  const layoutInput = createMemo(() => {
    const chartSize = size();
    return chartSize == null
      ? undefined
      : {
          root: computeRoot({ children: props.chartProps.data }, chartSize),
          size: chartSize,
          aspectRatio: props.chartProps.aspectRatio,
          nodeInset: props.chartProps.nodeInset,
          nodeGap: props.chartProps.nodeGap,
        };
  });

  // The nodes the user drilled down through, the top one first. A new layout starts over from the top.
  const [nestIndex, setNestIndex] = createSignal<ReadonlyArray<TreemapNode>>(() => {
    const input = layoutInput();
    return input == null ? [] : [input.root];
  });

  const formatRoot = createMemo<TreemapNode | undefined>(() => {
    const input = layoutInput();
    const currentRoot = nestIndex().at(-1);
    if (input == null || currentRoot == null) {
      return undefined;
    }
    const root = currentRoot === input.root ? currentRoot : computeRoot(currentRoot, input.size);
    return squarify(root, input.aspectRatio, input.nodeInset, input.nodeGap);
  });

  const graphicalItems = createMemo(() => theme()?.graphicalItems);
  const pageBackground = createMemo(() => getEffectivePageBackground(theme()));
  const chartAttributes = createMemo<Record<string, unknown>>(() => ({
    ...pickSvgPropertiesKeepCase(omit(props.chartProps, "children", "class", "id")),
    ...(props.chartProps.class == null ? undefined : { class: props.chartProps.class }),
    id: props.id,
  }));
  const chartHasOwnColors = createMemo(() => hasOwnColors(props.chartProps));
  const typography = createMemo(() => theme()?.typography);
  const sharedContext = {
    getId: () => props.id,
    getProps: () => props.chartProps,
    chartAttributes,
    hasOwnColors: chartHasOwnColors,
    graphicalItems,
    pageBackground,
    typography,
  };

  const labelEntries = createMemo(() => getLabelListEntries(formatRoot(), sharedContext));
  const defaultLabels = createMemo<ReadonlyMap<TooltipIndex, TreemapLabelListEntry>>(() => {
    const { label, content } = props.chartProps;
    const showDefaultLabels = (label == null || label === true) && content == null;
    return new Map(
      showDefaultLabels
        ? labelEntries()
            .filter(isDefaultLabelVisible)
            .map((entry) => [entry.payload.tooltipIndex, entry])
        : [],
    );
  });

  const nodeViews = createMemo<TreemapNodeViewData | undefined>(() => {
    const formatted = formatRoot();
    if (formatted == null) {
      return undefined;
    }
    const attributes = chartAttributes();
    const labels = defaultLabels();
    const isNest = props.chartProps.type === "nest";
    const build = (
      node: TreemapNode,
      root: TreemapNode,
      branchIndex: number | undefined,
    ): TreemapNodeViewData => ({
      node,
      root,
      nodeProps: { ...attributes, ...node, root },
      label: labels.get(node.tooltipIndex),
      branchIndex,
      children:
        isNest && node.depth > 0
          ? []
          : (node.children ?? []).map((child) => build(child, node, branchIndex ?? child.index)),
    });
    return build(formatted, formatted, undefined);
  });

  const context: TreemapContext = {
    ...sharedContext,
    onNestClick: (node) => {
      if (node.children) {
        setNestIndex((previous) => [...previous, node]);
      }
    },
  };

  const tooltipConfig = createMemo<TooltipPayloadConfiguration>(() => {
    const { stroke, colorPanel, dataKey, nameKey } = props.chartProps;
    const fill = splitFill(props.chartProps.fill).color;
    const themeItems = graphicalItems();
    /*
     * `fill` and `stroke` are the explicit Treemap props. The first theme color stays the series
     * fallback for a node that resolved no fill of its own; per-node colors come from `getEntryColor`.
     */
    const seriesFill = fill ?? splitFill(themeItems?.[0]?.fill).color;
    const colorSource: TreemapTooltipColorSource = {
      fill,
      stroke,
      colorPanel,
      graphicalItems: themeItems,
    };
    return {
      dataDefinedOnItem: formatRoot(),
      getPosition: noop,
      /*
       * Without a theme, keep the legacy tooltip color: the datum colors, then the Treemap `fill`.
       * Legacy nested tiles are transparent, so their rendered fill would make the tooltip text invisible.
       */
      ...(themeItems == null
        ? {}
        : { getEntryColor: (entry: unknown) => getTreemapTooltipColor(entry, colorSource) }),
      settings: {
        stroke: stroke ?? themeItems?.[0]?.stroke,
        strokeWidth: undefined,
        fill: seriesFill,
        dataKey,
        nameKey,
        name: undefined, // Each TreemapNode has its own name
        hide: false,
        type: undefined,
        color: seriesFill,
        unit: "",
        graphicalItemId: props.id,
      },
    };
  });

  const handleTouchMove = (event: TouchEvent): void => {
    const touch = event.touches[0];
    if (touch == null || document.elementFromPoint == null) {
      return;
    }
    const target = document.elementFromPoint(touch.clientX, touch.clientY);
    if (target == null || !("getAttribute" in target)) {
      return;
    }
    const itemIndex = target.getAttribute(DATA_ITEM_INDEX_ATTRIBUTE_NAME);
    const activeNode = treemapPayloadSearcher(formatRoot(), itemIndex);
    if (!isTreemapNode(activeNode)) {
      return;
    }
    store?.actions.tooltip.setActiveMouseOverItemIndex({
      activeIndex: itemIndex,
      activeDataKey: props.chartProps.dataKey,
      activeCoordinate: getNodeCenter(activeNode),
      activeGraphicalItemId: props.id,
    });
  };

  // The surface keeps the plain color, which elements without a fill of their own inherit.
  const surfaceProps = createMemo(() => {
    const attributes = omit(chartAttributes(), "class", "style", "type");
    return { ...attributes, fill: splitFill(props.chartProps.fill).color };
  });

  const labelFromProp = (): ImplicitLabelListType | undefined =>
    props.chartProps.label === true ? undefined : props.chartProps.label;

  const getBreadcrumb = (item: TreemapNode): string => {
    const { nameKey } = props.chartProps;
    const name = typeof nameKey === "function" ? undefined : item[nameKey];
    return typeof name === "string" ? name : "root";
  };

  return (
    <Show when={size()}>
      {(s) => (
        <>
          <SetTooltipEntrySettings tooltipEntrySettings={tooltipConfig()} />
          <Surface
            {...surfaceProps()}
            width={s().width}
            height={s().height}
            onTouchMove={handleTouchMove}
          >
            <AllZIndexPortals isPanorama={false}>
              <Show when={nodeViews()}>
                {(view) => <TreemapNodeView context={context} view={view()} />}
              </Show>
              <TreemapLabelListProvider entries={labelEntries()} graphicalItems={graphicalItems()}>
                <LabelListFromLabelProp label={labelFromProp()} pointerEvents="none" />
                {props.chartProps.children}
              </TreemapLabelListProvider>
            </AllZIndexPortals>
          </Surface>
          <Show when={props.chartProps.type === "nest"}>
            <div
              class="recharts-treemap-nest-index-wrapper"
              style={{ "margin-top": "8px", "text-align": "center" }}
            >
              <For each={nestIndex()} keyed={false}>
                {(item, i) => (
                  <div
                    class="recharts-treemap-nest-index-box"
                    style={{
                      cursor: "pointer",
                      display: "inline-block",
                      padding: "0 7px",
                      ...(graphicalItems() == null ? { background: "#000", color: "#fff" } : {}),
                      "margin-right": "3px",
                      ...context.typography(),
                    }}
                    onClick={() => setNestIndex((previous) => previous.slice(0, i + 1))}
                  >
                    {props.chartProps.nestIndexContent
                      ? props.chartProps.nestIndexContent(item(), i)
                      : getBreadcrumb(item())}
                  </div>
                )}
              </For>
            </div>
          </Show>
        </>
      )}
    </Show>
  );
};

/**
 * The Treemap chart is used to visualize hierarchical data using nested rectangles.
 *
 * @consumes ResponsiveContainerContext
 * @consumes RechartsThemeContext
 * @provides TooltipEntrySettings
 * @public
 */
export const Treemap = (outsideProps: TreemapProps): JSX.Element => {
  const props = resolveDefaultProps(outsideProps, treemapDefaultProps);
  const id = useUniqueId("recharts-treemap", () => props.id);
  return (
    <RechartsStoreProvider
      preloadedState={{ options: treemapOptions } satisfies Partial<RechartsRootState>}
    >
      <ReportChartMargin margin={zeroMargin} />
      <ReportEventSettings
        throttleDelay={props.throttleDelay}
        throttledEvents={props.throttledEvents}
      />
      <RechartsWrapper
        class={props.class}
        style={props.style}
        width={props.width}
        height={props.height}
        responsive={false}
        dispatchTouchEvents={false}
      >
        <TreemapImpl chartProps={props} id={id} />
      </RechartsWrapper>
    </RechartsStoreProvider>
  );
};

Treemap.displayName = "Treemap";
