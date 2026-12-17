// Ported from recharts 3.11.3 src/chart/Sankey.tsx.
//
// A flow diagram: nodes (Rectangles) connected by value-weighted link ribbons (cubic-Bézier paths).
//
// Solid deviations: `RegisterGraphicalItemId` -> `useUniqueId`; es-toolkit `maxBy`/`sumBy`/`get` -> inline;
// nodes and links render by index, so that their elements survive a data, size or theme change;
// the element forms of `node`, `link` and `label` are not supported (no cloneElement);
// the default shapes carry the mouse handlers themselves, because `mouseenter` does not bubble to a
// wrapping Layer when it is dispatched on the shape.
import { createEffect, createMemo, For, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Surface } from "../container/Surface";
import { AllZIndexPortals } from "../zIndex/ZIndexPortal";
import { Layer } from "../container/Layer";
import { Rectangle, type RectangleProps } from "../shape/Rectangle";
import {
  type CartesianLabelListEntry,
  CartesianLabelListContextProvider,
  type ImplicitLabelListType,
  LabelListFromLabelProp,
} from "../component/LabelList";
import { RechartsWrapper } from "./RechartsWrapper";
import { RechartsStoreProvider } from "../state/RechartsStoreProvider";
import { ReportChartMargin, useChartHeight, useChartWidth } from "../context/chartLayoutContext";
import { ReportEventSettings } from "../state/ReportEventSettings";
import { SetTooltipEntrySettings } from "../state/SetTooltipEntrySettings";
import { useAppStore } from "../state/hooks";
import { useUniqueId } from "../util/useUniqueId";
import { isNotNil, noop } from "../util/DataUtils";
import { isPositiveNumber } from "../util/isWellBehavedNumber";
import { getValueByDataKey } from "../util/ChartUtils";
import { type RequiresDefaultProps, resolveDefaultProps } from "../util/resolveDefaultProps";
import {
  type CamelSvgProps,
  svgPropertiesNoEvents,
  svgPropertiesNoEventsFromUnknownKeepCase,
  svgPropertiesNoEventsKeepCase,
} from "../util/svgPropertiesNoEvents";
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
  TrapezoidViewBox,
} from "../util/types";
import {
  type ColorGraphicalItemStyle,
  type ColorStyles2D,
  getColorGraphicalItems,
} from "../theme/themeFill";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { getOwnStyles, hasOwnColors, withoutColors } from "../theme/dataEntryStyles";
import type { RechartsFill, RechartsFillDefinition } from "../fill/RechartsFill";
import { readEntryFill, useThemeFillObjects } from "../fill/fillDefinitions";

// ---- Types ----
type PathProps = Omit<
  CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
  "class" | "fill" | "stroke"
> & {
  class?: string;
  fill?: string;
  stroke?: string;
};

type RectProps = Omit<
  CamelSvgProps<JSX.RectSVGAttributes<SVGRectElement>>,
  "class" | "fill" | "stroke"
> & {
  name?: string;
  class?: string;
  fill?: string;
  stroke?: string;
};

/**
 * A link in the Sankey data.
 *
 * Valid SVG properties such as `stroke`, `strokeDasharray`, `opacity` or `class` are spread on the link path.
 * `id` and `d` are not, because ids must be unique and Sankey computes the path itself.
 * With a theme, a link that defines its own `fill` or `stroke` ignores the theme colors.
 */
interface LinkDataItem
  extends ColorStyles2D, Omit<PathProps, keyof ColorStyles2D | "id" | "target" | "d"> {
  source: number;
  target: number;
  value: number;
}
interface LinkDataItemDy extends LinkDataItem {
  dy: number;
  sy?: number;
  ty?: number;
}

export interface SankeyNode {
  dx: number;
  dy: number;
  name: string;
  value: number;
  x: number;
  y: number;
  depth: number;
  targetNodes: number[];
  targetLinks: number[];
  sourceNodes: number[];
  sourceLinks: number[];
  [k: string]: unknown;
}

export interface SankeyLink {
  target: number;
  source: number;
  value: number;
  sy: number;
  dy: number;
  ty: number;
}

/**
 * @public
 */
export interface SankeyData {
  nodes: ReadonlyArray<{ name?: string; [k: string]: unknown }>;
  links: LinkDataItem[];
}

/**
 * @public
 */
export interface NodeProps extends Omit<RectProps, "height" | "width" | "x" | "y"> {
  height: number;
  width: number;
  payload: SankeyNode;
  index: number;
  x: number;
  y: number;
}

/**
 * @public
 */
export interface LinkProps extends Omit<PathProps, "targetX" | "targetY"> {
  sourceX: number;
  targetX: number;
  sourceY: number;
  targetY: number;
  sourceControlX: number;
  targetControlX: number;
  sourceRelativeY: number;
  targetRelativeY: number;
  linkWidth: number;
  index: number;
  // payload is the link with source/target replaced by the resolved node objects.
  payload: {
    source: SankeyNode;
    target: SankeyNode;
    value: number;
    dy: number;
    sy?: number;
    ty?: number;
  };
}

export type SankeyNodeProps = NodeProps;
export type SankeyLinkProps = LinkProps;

/**
 * @public
 */
export type SankeyElementType = "node" | "link";

/**
 * The `node` prop: a function that draws one node, or the props of the default {@link Rectangle}.
 * The element form of recharts has no Solid equivalent.
 *
 * @public
 */
export type SankeyNodeOptions = ((props: NodeProps) => JSX.Element) | RectangleProps;

/**
 * The `link` prop: a function that draws one link, or the SVG props of the default path.
 * The element form of recharts has no Solid equivalent.
 *
 * @public
 */
export type SankeyLinkOptions = ((props: LinkProps) => JSX.Element) | PathProps;

/**
 * @public
 */
export type SankeyVerticalAlign = "justify" | "top";
type SankeyHorizontalAlign = "left" | "justify";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v != null;
const isArr = (v: unknown): v is ReadonlyArray<unknown> => Array.isArray(v);

// ---- Pure layout (ported verbatim) ----
/**
 * Stroke opacity of links that take their color from the theme.
 *
 * Links are painted in the color of their source node, so that a flow keeps its color
 * from one end to the other. They are drawn with reduced opacity so that the nodes stand out,
 * and so that overlapping links stay see-through.
 */
export const THEMED_LINK_STROKE_OPACITY = 0.4;

const interpolationGenerator = (a: number, b: number) => {
  const ka = +a;
  const kb = b - ka;
  return (t: number) => ka + kb * t;
};
const centerY = (node: SankeyNode): number => node.y + node.dy / 2;

const cubicValue = (
  start: number,
  control1: number,
  control2: number,
  end: number,
  t: number,
): number => {
  const inverseT = 1 - t;
  return (
    inverseT ** 3 * start +
    3 * inverseT ** 2 * t * control1 +
    3 * inverseT * t ** 2 * control2 +
    t ** 3 * end
  );
};
const getValue = (entry: { value?: number } | undefined): number => (entry && entry.value) || 0;
const getSumOfIds = (links: ReadonlyArray<LinkDataItem>, ids: number[]): number =>
  ids.reduce((result, id) => result + getValue(links[id]), 0);
const sumBy = <T,>(arr: ReadonlyArray<T>, fn: (x: T) => number): number =>
  arr.reduce((s, x) => s + fn(x), 0);

const getSumWithWeightedSource = (
  tree: ReadonlyArray<SankeyNode>,
  links: ReadonlyArray<LinkDataItemDy>,
  ids: number[],
): number =>
  ids.reduce((result, id) => {
    const link = links[id];
    if (link == null) {
      return result;
    }
    const sourceNode = tree[link.source];
    if (sourceNode == null) {
      return result;
    }
    return result + centerY(sourceNode) * getValue(links[id]);
  }, 0);

const getSumWithWeightedTarget = (
  tree: ReadonlyArray<SankeyNode>,
  links: ReadonlyArray<LinkDataItemDy>,
  ids: ReadonlyArray<number>,
): number =>
  ids.reduce((result, id) => {
    const link = links[id];
    if (link == null) {
      return result;
    }
    const targetNode = tree[link.target];
    if (targetNode == null) {
      return result;
    }
    return result + centerY(targetNode) * getValue(links[id]);
  }, 0);

const ascendingY = (a: { y: number }, b: { y: number }): number => a.y - b.y;

type NodeAdjacency = {
  sourceNodes: number[];
  sourceLinks: number[];
  targetNodes: number[];
  targetLinks: number[];
};

/**
 * For every node, finds the links that point to it and the links that leave it, in one pass over the links.
 * The indexes in each list are in the same order as the links. Links with a missing or out of range end are skipped.
 *
 * @param links all links
 * @param nodeCount number of nodes
 * @returns adjacency of each node, by node index
 */
const getAdjacencyOfNodes = (
  links: ReadonlyArray<LinkDataItem>,
  nodeCount: number,
): NodeAdjacency[] => {
  const result: NodeAdjacency[] = [];
  for (let id = 0; id < nodeCount; id++) {
    result.push({ sourceNodes: [], sourceLinks: [], targetNodes: [], targetLinks: [] });
  }
  const isNodeIndex = (value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value < nodeCount;

  for (let i = 0, len = links.length; i < len; i++) {
    const link = links[i];
    if (link == null) {
      continue;
    }
    const { source, target } = link;
    /*
     * A link with one end outside the nodes is skipped on both ends. Recording the valid end alone
     * would give that node a phantom source, so it would no longer count as a root of the layout.
     */
    if (!isNodeIndex(source) || !isNodeIndex(target)) {
      continue;
    }

    const sourceAdjacency = result[source];
    sourceAdjacency?.targetNodes.push(target);
    sourceAdjacency?.targetLinks.push(i);

    const targetAdjacency = result[target];
    targetAdjacency?.sourceNodes.push(source);
    targetAdjacency?.sourceLinks.push(i);
  }

  return result;
};

const updateDepthOfTargets = (
  tree: SankeyNode[],
  curNode: SankeyNode,
  onPath: Set<SankeyNode> = new Set(),
): void => {
  const { targetNodes } = curNode;

  /*
   * `onPath` holds the nodes on the current recursion path, so a link that points back to one of them
   * is skipped instead of followed. Depth is the longest path to a node, so it grows on every trip
   * around a cycle and the `newDepth > target.depth` guard below stays true forever: without this the
   * recursion has no fixed point and exhausts the call stack.
   *
   * This tracks the current path and not every node already seen, because a node in a directed acyclic
   * graph is legitimately reached again by a longer route, and that is the route whose depth wins.
   */
  onPath.add(curNode);

  for (let i = 0, len = targetNodes.length; i < len; i++) {
    const targetNode = targetNodes[i];
    if (targetNode == null) {
      continue;
    }
    const target = tree[targetNode];

    if (target && !onPath.has(target)) {
      const newDepth = curNode.depth + 1;
      /*
       * Only recurse when the depth grows. Depth is the longest path to a node, so once it stops increasing
       * the subtree is already up to date; without this guard every path through the graph is walked
       * separately, which explodes combinatorially on dense graphs.
       */
      if (newDepth > target.depth) {
        target.depth = newDepth;
        updateDepthOfTargets(tree, target, onPath);
      }
    }
  }

  onPath.delete(curNode);
};

const getNodesTree = (
  { nodes, links }: SankeyData,
  width: number,
  nodeWidth: number,
  align: SankeyHorizontalAlign,
): { tree: SankeyNode[]; maxDepth: number } => {
  const adjacencyOfNodes = getAdjacencyOfNodes(links, nodes.length);
  const tree: SankeyNode[] = nodes.map((entry, index): SankeyNode => {
    const result = adjacencyOfNodes[index] ?? {
      sourceNodes: [],
      sourceLinks: [],
      targetNodes: [],
      targetLinks: [],
    };
    return {
      ...entry,
      ...result,
      name: typeof entry.name === "string" ? entry.name : "",
      x: 0,
      y: 0,
      dx: 0,
      dy: 0,
      value: Math.max(
        getSumOfIds(links, result.sourceLinks),
        getSumOfIds(links, result.targetLinks),
      ),
      depth: 0,
    };
  });
  for (let i = 0, len = tree.length; i < len; i++) {
    const node = tree[i];
    if (node != null && !node.sourceNodes.length) {
      updateDepthOfTargets(tree, node);
    }
  }
  const maxDepth = tree.reduce((m, e) => (e.depth > m ? e.depth : m), 0);
  if (maxDepth >= 1) {
    const childWidth = (width - nodeWidth) / maxDepth;
    for (let i = 0, len = tree.length; i < len; i++) {
      const node = tree[i];
      if (node == null) {
        continue;
      }
      if (!node.targetNodes.length && align === "justify") {
        node.depth = maxDepth;
      }
      node.x = node.depth * childWidth;
      node.dx = nodeWidth;
    }
  }
  return { tree, maxDepth };
};

const getDepthTree = (tree: SankeyNode[]): SankeyNode[][] => {
  const result: SankeyNode[][] = [];
  for (let i = 0, len = tree.length; i < len; i++) {
    const node = tree[i];
    if (node == null) {
      continue;
    }
    if (!result[node.depth]) {
      result[node.depth] = [];
    }
    result[node.depth]?.push(node);
  }
  return result;
};

const updateYOfTree = (
  depthTree: SankeyNode[][],
  height: number,
  nodePadding: number,
  links: ReadonlyArray<LinkDataItem>,
  verticalAlign: SankeyVerticalAlign,
): LinkDataItemDy[] => {
  let yRatio = Math.min(
    ...depthTree.map((nodes) => {
      const sum = sumBy(nodes, getValue);
      return sum === 0 ? Infinity : (height - (nodes.length - 1) * nodePadding) / sum;
    }),
  );
  if (yRatio === Infinity) {
    yRatio = 0;
  }
  for (let d = 0, maxDepth = depthTree.length; d < maxDepth; d++) {
    const nodes = depthTree[d];
    if (nodes == null) {
      continue;
    }
    if (verticalAlign === "top") {
      let currentY = 0;
      for (const node of nodes) {
        node.dy = node.value * yRatio;
        node.y = currentY;
        currentY += node.dy + nodePadding;
      }
    } else {
      for (let i = 0, len = nodes.length; i < len; i++) {
        const node = nodes[i];
        if (node == null) {
          continue;
        }
        node.y = i;
        node.dy = node.value * yRatio;
      }
    }
  }
  return links.map((link): LinkDataItemDy => ({ ...link, dy: getValue(link) * yRatio }));
};

const resolveCollisions = (
  depthTree: SankeyNode[][],
  height: number,
  nodePadding: number,
  sort = true,
): void => {
  for (const nodes of depthTree) {
    if (nodes == null) {
      continue;
    }
    const n = nodes.length;
    if (sort) {
      nodes.sort(ascendingY);
    }
    let y0 = 0;
    for (let j = 0; j < n; j++) {
      const node = nodes[j];
      if (node == null) {
        continue;
      }
      const dy = y0 - node.y;
      if (dy > 0) {
        node.y += dy;
      }
      y0 = node.y + node.dy + nodePadding;
    }
    y0 = height + nodePadding;
    for (let j = n - 1; j >= 0; j--) {
      const node = nodes[j];
      if (node == null) {
        continue;
      }
      const dy = node.y + node.dy + nodePadding - y0;
      if (dy > 0) {
        node.y -= dy;
        y0 = node.y;
      } else {
        break;
      }
    }
  }
};

const relaxLeftToRight = (
  tree: ReadonlyArray<SankeyNode>,
  depthTree: SankeyNode[][],
  links: ReadonlyArray<LinkDataItemDy>,
  alpha: number,
): void => {
  for (const nodes of depthTree) {
    if (nodes == null) {
      continue;
    }
    for (const node of nodes) {
      if (node.sourceLinks.length) {
        const sourceSum = getSumOfIds(links, node.sourceLinks);
        const weightedSum = getSumWithWeightedSource(tree, links, node.sourceLinks);
        const y = sourceSum === 0 ? centerY(node) : weightedSum / sourceSum;
        node.y += (y - centerY(node)) * alpha;
      }
    }
  }
};

const relaxRightToLeft = (
  tree: ReadonlyArray<SankeyNode>,
  depthTree: SankeyNode[][],
  links: ReadonlyArray<LinkDataItemDy>,
  alpha: number,
): void => {
  for (let i = depthTree.length - 1; i >= 0; i--) {
    const nodes = depthTree[i];
    if (nodes == null) {
      continue;
    }
    for (const node of nodes) {
      if (node.targetLinks.length) {
        const targetSum = getSumOfIds(links, node.targetLinks);
        const weightedSum = getSumWithWeightedTarget(tree, links, node.targetLinks);
        const y = targetSum === 0 ? centerY(node) : weightedSum / targetSum;
        node.y += (y - centerY(node)) * alpha;
      }
    }
  }
};

const updateYOfLinks = (tree: SankeyNode[], links: LinkDataItemDy[]): void => {
  for (const node of tree) {
    let sy = 0;
    let ty = 0;
    node.targetLinks.sort(
      (a, b) => (tree[links[a]?.target ?? -1]?.y ?? 0) - (tree[links[b]?.target ?? -1]?.y ?? 0),
    );
    node.sourceLinks.sort(
      (a, b) => (tree[links[a]?.source ?? -1]?.y ?? 0) - (tree[links[b]?.source ?? -1]?.y ?? 0),
    );
    for (const targetLink of node.targetLinks) {
      const link = links[targetLink];
      if (link) {
        link.sy = sy;
        sy += link.dy;
      }
    }
    for (const sourceLink of node.sourceLinks) {
      const link = links[sourceLink];
      if (link) {
        link.ty = ty;
        ty += link.dy;
      }
    }
  }
};

const getLinkYAtX = (
  sourceNode: SankeyNode,
  targetNode: SankeyNode,
  link: LinkDataItemDy,
  x: number,
): number => {
  const sourceX = sourceNode.x + sourceNode.dx;
  const targetX = targetNode.x;
  const progress = targetX === sourceX ? 0 : (x - sourceX) / (targetX - sourceX);
  const boundedProgress = Math.min(Math.max(progress, 0), 1);
  const sourceY = sourceNode.y + (link.sy ?? 0) + link.dy / 2;
  const targetY = targetNode.y + (link.ty ?? 0) + link.dy / 2;

  return cubicValue(sourceY, sourceY, targetY, targetY, boundedProgress);
};

const resolveNodeLinkCollisions = (
  tree: SankeyNode[],
  depthTree: SankeyNode[][],
  links: LinkDataItemDy[],
  height: number,
  nodePadding: number,
): void => {
  const depthByNode = new Map<SankeyNode, number>();

  for (let depth = 0; depth < depthTree.length; depth++) {
    const nodes = depthTree[depth];
    if (nodes == null) {
      continue;
    }

    for (const node of nodes) {
      depthByNode.set(node, depth);
    }
  }

  for (let depth = 0; depth < depthTree.length; depth++) {
    const nodes = depthTree[depth];
    if (nodes == null || nodes.length === 0) {
      continue;
    }

    const depthX = nodes[0] == null ? undefined : nodes[0].x + nodes[0].dx / 2;
    if (depthX == null) {
      continue;
    }

    const fixedObstacles = links.flatMap((link) => {
      const sourceNode = tree[link.source];
      const targetNode = tree[link.target];
      if (sourceNode == null || targetNode == null) {
        return [];
      }

      const sourceDepth = depthByNode.get(sourceNode);
      const targetDepth = depthByNode.get(targetNode);
      if (sourceDepth == null || targetDepth == null) {
        return [];
      }

      if (
        depth <= Math.min(sourceDepth, targetDepth) ||
        depth >= Math.max(sourceDepth, targetDepth)
      ) {
        return [];
      }

      const y = getLinkYAtX(sourceNode, targetNode, link, depthX) - link.dy / 2;
      return [{ y, dy: link.dy, fixed: true as const }];
    });

    const containedNodeObstacles = fixedObstacles.filter((obstacle) =>
      nodes.some((node) => node.y >= obstacle.y && node.y + node.dy <= obstacle.y + obstacle.dy),
    );

    if (containedNodeObstacles.length === 0) {
      continue;
    }

    type CollisionItem =
      | { node: SankeyNode; fixed: false }
      | { y: number; dy: number; fixed: true };
    const getItemY = (item: CollisionItem): number => (item.fixed ? item.y : item.node.y);
    const getItemHeight = (item: CollisionItem): number => (item.fixed ? item.dy : item.node.dy);
    let items: CollisionItem[] = [
      ...nodes.map((node) => ({ node, fixed: false as const })),
      ...containedNodeObstacles,
    ].sort((a, b) => getItemY(a) - getItemY(b));

    let nextY = 0;
    for (const item of items) {
      if (item.fixed) {
        nextY = Math.max(nextY, item.y + item.dy + nodePadding);
        continue;
      }

      if (item.node.y < nextY) {
        item.node.y = nextY;
      }
      nextY = item.node.y + item.node.dy + nodePadding;
    }

    items = items.sort((a, b) => getItemY(a) - getItemY(b));

    let previousY = height + nodePadding;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item == null) {
        continue;
      }

      if (item.fixed) {
        previousY = Math.min(previousY, item.y - nodePadding);
        continue;
      }

      // This backward pass only keeps moved nodes within the chart bounds.
      // It intentionally does not iterate again against fixed obstacles above,
      // because this fix is scoped to the fully-contained skipped-depth case.
      const dy = item.node.y + getItemHeight(item) + nodePadding - previousY;
      if (dy > 0) {
        item.node.y -= dy;
      }
      previousY = item.node.y;
    }
  }
};

export const computeData = ({
  data,
  width,
  height,
  iterations,
  nodeWidth,
  nodePadding,
  sort,
  verticalAlign,
  align,
}: {
  data: SankeyData;
  width: number;
  height: number;
  iterations: number;
  nodeWidth: number;
  nodePadding: number;
  sort: boolean;
  verticalAlign: SankeyVerticalAlign;
  align: SankeyHorizontalAlign;
}): { nodes: SankeyNode[]; links: LinkDataItemDy[] } => {
  const { links } = data;
  const { tree } = getNodesTree(data, width, nodeWidth, align);
  const depthTree = getDepthTree(tree);
  const linksWithDy = updateYOfTree(depthTree, height, nodePadding, links, verticalAlign);
  resolveCollisions(depthTree, height, nodePadding, sort);
  if (verticalAlign === "justify") {
    let alpha = 1;
    for (let i = 1; i <= iterations; i++) {
      relaxRightToLeft(tree, depthTree, linksWithDy, (alpha *= 0.99));
      resolveCollisions(depthTree, height, nodePadding, sort);
      relaxLeftToRight(tree, depthTree, linksWithDy, alpha);
      resolveCollisions(depthTree, height, nodePadding, sort);
    }
  }
  updateYOfLinks(tree, linksWithDy);
  resolveNodeLinkCollisions(tree, depthTree, linksWithDy, height, nodePadding);
  updateYOfLinks(tree, linksWithDy);
  return { nodes: tree, links: linksWithDy };
};

/**
 * SVG props read from a node or link data entry.
 */
type EntrySvgProps = Record<string, unknown>;

type ResolvedStyles = {
  /**
   * Styles from the theme. Explicit props override these.
   */
  themeStyles: ColorStyles2D;
  /**
   * SVG props from the data entry. These override the explicit props.
   */
  ownStyles: EntrySvgProps;
};

type ResolvedNodeStyles = ResolvedStyles & {
  /**
   * The fill definition of the node: from its data entry, from the `node` prop, or from the theme.
   */
  fillDefinition: RechartsFillDefinition | undefined;
};

/**
 * Picks the SVG props of an object. A class comes out as `class`, whether it is spelled `class` or `className`.
 */
function pickSvgProps(input: unknown): EntrySvgProps {
  const svgProps = svgPropertiesNoEventsFromUnknownKeepCase(input) ?? {};
  delete svgProps.className;
  const classValue = isObj(input) ? (input.class ?? input.className) : undefined;
  if (typeof classValue === "string") {
    svgProps.class = classValue;
  }
  return svgProps;
}

/**
 * Reads the SVG props that a node or link data entry applies to its shape.
 *
 * - `id` is removed, because ids must be unique on the page and the data entry is not the only place they could come from.
 * - `target` is removed, because in a link it is the index of the target node, not the SVG `target` attribute.
 * - `d` is removed, because Sankey computes the link path. Node position and size are set after these props for the same reason.
 * @param entry entry from `data.nodes` or `data.links`
 */
function getEntrySvgProps(entry: unknown): EntrySvgProps {
  const result: EntrySvgProps = {};
  for (const [key, entryValue] of Object.entries(pickSvgProps(entry))) {
    if (key === "id" || key === "target" || key === "d") {
      continue;
    }
    // a fill object counts by its color; it paints through its definition
    const value = key === "fill" ? readEntryFill(entry).color : entryValue;
    // Skip null and undefined, so that `{ stroke: undefined }` keeps the stroke from props, the theme or the defaults.
    if (value != null) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * SVG props of the object form of the `node` or `link` prop.
 * @param content the `node` or `link` prop
 */
function getContentSvgProps(
  content: SankeyNodeOptions | SankeyLinkOptions | undefined,
): EntrySvgProps {
  return typeof content === "object" && !("nodeType" in content) ? pickSvgProps(content) : {};
}

/**
 * Resolves the theme and data styles of a single node.
 *
 * Valid SVG props from the data entry are always spread on the node, with or without a theme.
 *
 * With a theme, nodes take the theme colors by their index in `data.nodes`,
 * so that a node keeps its color when the layout or sorting changes.
 * A node whose data entry or `node` prop defines its own `fill` or `stroke` drops the theme fill and stroke together,
 * and keeps the other theme styles.
 * @param themeGraphicalItems graphicalItems of the active theme, or undefined if there is no theme
 * @param themeFillObjects the fill object of each theme entry, from {@link useThemeFillObjects}
 * @param dataNode entry from `data.nodes`
 * @param index index of the node in `data.nodes`
 * @param nodeContent the `node` prop
 */
function resolveNodeStyles(
  themeGraphicalItems: ReadonlyArray<ColorGraphicalItemStyle> | undefined,
  themeFillObjects: ReadonlyArray<RechartsFill | undefined>,
  dataNode: unknown,
  index: number,
  nodeContent: SankeyNodeOptions | undefined,
): ResolvedNodeStyles {
  const ownStyles = getEntrySvgProps(dataNode);
  const ownFillDefinition =
    readEntryFill(dataNode).fillObject?.definition ??
    readEntryFill(nodeContent).fillObject?.definition;
  if (themeGraphicalItems == null) {
    return { themeStyles: {}, ownStyles, fillDefinition: ownFillDefinition };
  }
  const themeItem =
    themeGraphicalItems.length === 0
      ? undefined
      : themeGraphicalItems[index % themeGraphicalItems.length];
  const hasExplicitColors =
    hasOwnColors(ownStyles) || hasOwnColors(getContentSvgProps(nodeContent));
  // Styles without a color of their own merge with the theme.
  return {
    themeStyles: getOwnStyles(hasExplicitColors ? withoutColors(themeItem) : themeItem),
    ownStyles,
    fillDefinition:
      ownFillDefinition ??
      (hasExplicitColors || themeFillObjects.length === 0
        ? undefined
        : themeFillObjects[index % themeFillObjects.length]?.definition),
  };
}

/**
 * Resolves the theme and data styles of a single link.
 *
 * Valid SVG props from the data entry are always spread on the link, with or without a theme.
 *
 * With a theme, links take the color of their source node, including colors from explicit props and from data,
 * and draw it with {@link THEMED_LINK_STROKE_OPACITY}. Explicit `link` props override these field by field,
 * so `link={{ stroke: 'red' }}` keeps the see-through links.
 * A link whose data entry defines its own `fill` or `stroke` drops the theme color, and keeps the theme opacity.
 * @param themeGraphicalItems graphicalItems of the active theme, or undefined if there is no theme
 * @param dataLink entry from `data.links`
 * @param sourceNodeProps resolved props of the source node
 */
function resolveLinkStyles(
  themeGraphicalItems: ReadonlyArray<ColorGraphicalItemStyle> | undefined,
  dataLink: unknown,
  sourceNodeProps: NodeProps | undefined,
): ResolvedStyles {
  const ownStyles = getEntrySvgProps(dataLink);
  if (themeGraphicalItems == null) {
    return { themeStyles: {}, ownStyles };
  }
  if (hasOwnColors(ownStyles)) {
    return { themeStyles: { strokeOpacity: THEMED_LINK_STROKE_OPACITY }, ownStyles };
  }
  const sourceColor =
    getRenderedPaint(sourceNodeProps, "fill") ?? getRenderedPaint(sourceNodeProps, "stroke");
  if (sourceColor == null) {
    return { themeStyles: {}, ownStyles };
  }
  return {
    themeStyles: { stroke: sourceColor, strokeOpacity: THEMED_LINK_STROKE_OPACITY },
    ownStyles,
  };
}

/**
 * Returns true if the value is a color that paints something, as opposed to a missing color or `none`.
 * @param value fill or stroke
 */
function isPaint(value: unknown): value is string {
  return typeof value === "string" && value !== "none";
}

type PaintedProps = { fill?: unknown; stroke?: unknown; style?: unknown };

/**
 * Returns the color that a node or link is actually painted with.
 * Inline `style` wins over the presentation attribute, same as in the browser.
 * @param props resolved props of a node or link
 * @param key which paint to read
 * @returns the color, or undefined if the shape is not painted with a color
 */
function getRenderedPaint(
  props: PaintedProps | undefined,
  key: "fill" | "stroke",
): string | undefined {
  if (props == null) {
    return undefined;
  }
  const { style } = props;
  const fromStyle: unknown =
    style != null && typeof style === "object" ? Reflect.get(style, key) : undefined;
  if (fromStyle != null) {
    return isPaint(fromStyle) ? fromStyle : undefined;
  }
  const fromAttribute = props[key];
  return isPaint(fromAttribute) ? fromAttribute : undefined;
}

/**
 * Link styles used when there is no theme. A themed Sankey does not use these at all.
 */
const legacyLinkStyles = { stroke: "#333", strokeOpacity: "0.2" } as const;

/**
 * Node styles used when there is no theme. A themed Sankey does not use these at all.
 */
const legacyNodeStyles = { fill: "#0088fe", fillOpacity: "0.8" } as const;

/**
 * The fill the node is actually rendered with.
 *
 * `SankeyNodeItem` puts the legacy default fill on the rectangle first and spreads the node props over
 * it, so an explicit `fill` wins over the default. An inline `style.fill` wins over the `fill`
 * attribute in the CSS cascade, so it wins over both.
 *
 * @param nodeProps resolved props of the node
 * @param hasTheme true if a theme is active, in which case the legacy styles are not applied
 * @returns the fill of the rendered node, undefined when the node has no fill of its own
 */
function getRenderedNodeFill(nodeProps: NodeProps, hasTheme: boolean): string | undefined {
  const { style } = nodeProps;
  const styleFill = isObj(style) ? style.fill : undefined;
  if (typeof styleFill === "string") {
    return styleFill;
  }
  if (typeof nodeProps.fill === "string") {
    return nodeProps.fill;
  }
  if (!hasTheme) {
    return legacyNodeStyles.fill;
  }
  return undefined;
}

const buildLinkProps = ({
  link,
  nodes,
  left,
  top,
  i,
  linkContent,
  linkCurvature,
  themeStyles,
  ownStyles,
}: {
  link: LinkDataItemDy;
  nodes: ReadonlyArray<SankeyNode>;
  top: number;
  left: number;
  linkContent: SankeyLinkOptions | undefined;
  i: number;
  linkCurvature: number;
} & ResolvedStyles): LinkProps | undefined => {
  const sourceNode = nodes[link.source];
  const targetNode = nodes[link.target];
  if (sourceNode == null || targetNode == null) {
    return undefined;
  }
  const { sy: sourceRelativeY = 0, ty: targetRelativeY = 0, dy: linkWidth } = link;
  const sourceX = sourceNode.x + sourceNode.dx + left;
  const targetX = targetNode.x + left;
  const interpolationFunc = interpolationGenerator(sourceX, targetX);

  // The geometry comes last, so that `targetX` and `targetY`, which are also valid SVG attributes, can't move the link.
  return {
    ...themeStyles,
    ...getContentSvgProps(linkContent),
    ...ownStyles,
    sourceX,
    targetX,
    sourceY: sourceNode.y + sourceRelativeY + linkWidth / 2 + top,
    targetY: targetNode.y + targetRelativeY + linkWidth / 2 + top,
    sourceControlX: interpolationFunc(linkCurvature),
    targetControlX: interpolationFunc(1 - linkCurvature),
    sourceRelativeY,
    targetRelativeY,
    linkWidth,
    index: i,
    payload: { ...link, source: sourceNode, target: targetNode },
  };
};

const buildNodeProps = ({
  node,
  nodeContent,
  top,
  left,
  i,
  themeStyles,
  ownStyles,
}: {
  node: SankeyNode;
  nodeContent: SankeyNodeOptions | undefined;
  top: number;
  left: number;
  i: number;
} & ResolvedStyles): NodeProps => ({
  ...themeStyles,
  ...getContentSvgProps(nodeContent),
  ...ownStyles,
  x: node.x + left,
  y: node.y + top,
  width: node.dx,
  height: node.dy,
  index: i,
  payload: node,
});

const getNodeCoordinateOfTooltip = (item: NodeProps): Coordinate => ({
  x: item.x + item.width / 2,
  y: item.y + item.height / 2,
});

const getLinkCoordinateOfTooltip = (item: LinkProps): Coordinate => ({
  x: (item.sourceX + item.targetX) / 2,
  y: (item.sourceY + item.targetY) / 2,
});

// activeIndex is `node-{i}` / `link-{i}`; resolve against the stored computed data.
export const sankeyPayloadSearcher: TooltipPayloadSearcher = (
  _data: unknown,
  activeIndex: TooltipIndex,
  computedData?: unknown,
  nameKey?: DataKey<unknown>,
): unknown => {
  if (activeIndex == null || typeof activeIndex !== "string") {
    return undefined;
  }
  if (!isObj(computedData)) {
    return undefined;
  }
  const [targetType, index] = activeIndex.split("-");
  const arr =
    targetType === "node"
      ? computedData.nodes
      : targetType === "link"
        ? computedData.links
        : undefined;
  const item = isArr(arr) ? arr[Number(index)] : undefined;
  if (!isObj(item) || !isObj(item.payload)) {
    return undefined;
  }
  const payload = item.payload;
  // Shape the result as {payload, name, value} so combineTooltipPayload can read
  // `value` (dataKey) and `name` — names resolve through the user's `nameKey`
  // (reference getPayloadOfTooltip: getValueByDataKey(payload, nameKey, '')),
  // falling back to "name" when no nameKey reaches the searcher.
  const resolveName = (target: unknown): unknown =>
    getValueByDataKey(target, nameKey ?? "name", "");
  if (targetType === "node") {
    return {
      payload,
      name: resolveName(payload),
      value: payload.value,
      color: getRenderedPaint(item, "fill"),
    };
  }
  const source = isObj(payload.source) ? resolveName(payload.source) : undefined;
  const target = isObj(payload.target) ? resolveName(payload.target) : undefined;
  return {
    payload,
    name: `${String(source)} - ${String(target)}`,
    value: payload.value,
    color: getRenderedPaint(item, "stroke"),
  };
};

interface SankeyOwnProps extends EventThrottlingProps {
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
   * dataKey prop in Sankey defines which key in the link objects represents the value of the link _in Tooltip only_.
   *
   * Unlike other charts where dataKey is used to extract values from the data array, in Sankey charts,
   * the value of each link is directly taken from the 'value' property of the link objects.
   *
   * @default 'value'
   */
  dataKey?: DataKey<unknown>;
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
   * The source data, including the array of nodes, and the relationships, represented by links.
   *
   * Note that Sankey requires a specific data structure.
   * Each node should have a unique index in the nodes array, and each link should reference these nodes by their indices.
   * This is different from other chart types in Recharts, which accept arbitrary data.
   *
   * @example
   * nodes: [
   *   { name: 'Visit' },
   *   { name: 'Direct-Favourite' },
   *   { name: 'Page-Click' },
   *   { name: 'Detail-Favourite' },
   *   { name: 'Lost' },
   * ],
   * links: [
   *   { source: 0, target: 1, value: 3728.3 },
   *   { source: 0, target: 2, value: 354170 },
   *   { source: 2, target: 3, value: 62429 },
   *   { source: 2, target: 4, value: 291741 },
   * ],
   */
  data: SankeyData;
  /**
   * The padding between the nodes
   * @default 10
   */
  nodePadding?: number;
  /**
   * The width of node
   * @default 10
   */
  nodeWidth?: number;
  /**
   * The curvature of width
   * @default 0.5
   */
  linkCurvature?: number;
  /**
   * The number of the iterations between the links
   * @default 32
   */
  iterations?: number;
  /**
   * If set an object, the option is the configuration of nodes.
   * If set a function, it draws the node.
   *
   * @example <Sankey node={MyCustomComponent} />
   * @example <Sankey node={{stroke: '#77c878', strokeWidth: 2}} />
   */
  node?: SankeyNodeOptions;
  /**
   * Renders one label for each node. Options:
   * - `true`: renders default labels with the node name;
   * - `false`: no labels are rendered;
   * - `object`: the props of LabelList component;
   * - `function`: a render function of custom label.
   *
   * @defaultValue false
   *
   * @example <Sankey label />
   * @example <Sankey label={{ position: 'right', fill: '#333' }} />
   * @example <Sankey><LabelList position="inside" /></Sankey>
   */
  label?: ImplicitLabelListType;
  /**
   * If set an object, the option is the configuration of links.
   * If set a function, it draws the link.
   *
   * @example <Sankey link={MyCustomComponent} />
   * @example <Sankey link={{ fill: '#77c878' }} />
   */
  link?: SankeyLinkOptions;
  /** Whether the chart measures its container. */
  responsive?: boolean;
  style?: JSX.CSSProperties;
  class?: string;
  children?: JSX.Element;
  /**
   * Turn on accessibility support for keyboard-only and screen reader users.
   *
   * @defaultValue true
   */
  accessibilityLayer?: boolean;
  title?: string;
  desc?: string;
  /**
   * Empty space around the container.
   *
   * @defaultValue {"top":5,"right":5,"bottom":5,"left":5}
   */
  margin?: Partial<Margin>;
  /**
   * The customized event handler of click on the area in this group
   */
  onClick?: (item: NodeProps | LinkProps, type: SankeyElementType, e: MousePointer) => void;
  /**
   * The customized event handler of mouseenter on the area in this group
   */
  onMouseEnter?: (item: NodeProps | LinkProps, type: SankeyElementType, e: MousePointer) => void;
  /**
   * The customized event handler of mouseleave on the area in this group
   */
  onMouseLeave?: (item: NodeProps | LinkProps, type: SankeyElementType, e: MousePointer) => void;
  /**
   * Whether to sort the nodes on the y axis, or to display them as user-defined.
   * @default true
   */
  sort?: boolean;
  /**
   * Controls the vertical spacing of nodes within a depth. 'justify' distributes nodes evenly and balances link paths, while 'top' positions the group starting from the top edge of the chart.
   * @default 'justify'
   */
  verticalAlign?: SankeyVerticalAlign;
  /**
   * If set to 'justify', the start nodes will be aligned to the left edge of the chart and the end nodes will be aligned to the right edge of the chart. If set to 'left', the start nodes will be aligned to the left edge of the chart.
   * @default 'justify'
   */
  align?: SankeyHorizontalAlign;
}

/**
 * @public
 */
export type SankeyProps = Omit<
  CamelSvgProps<JSX.SvgSVGAttributes<SVGSVGElement>>,
  keyof SankeyOwnProps | "fill" | "stroke" | "name" | "role" | "id" | "tabIndex"
> &
  SankeyOwnProps & {
    fill?: string;
    stroke?: string;
    name?: string;
    role?: JSX.AriaAttributes["role"];
    id?: string;
    tabIndex?: number;
  };

export const sankeyDefaultProps = {
  accessibilityLayer: true,
  align: "justify",
  dataKey: "value",
  iterations: 32,
  label: false,
  linkCurvature: 0.5,
  margin: { top: 5, right: 5, bottom: 5, left: 5 },
  nameKey: "name",
  nodePadding: 10,
  nodeWidth: 10,
  sort: true,
  verticalAlign: "justify",
  responsive: false,
} as const satisfies Partial<SankeyProps>;

const sankeyOptions: ChartOptions = {
  chartName: "Sankey",
  defaultTooltipEventType: "item",
  validateTooltipEventTypes: ["item"],
  tooltipPayloadSearcher: sankeyPayloadSearcher,
  eventEmitter: undefined,
};

type ResolvedSankeyProps = RequiresDefaultProps<SankeyProps, typeof sankeyDefaultProps>;

type SankeyLayout = {
  nodes: ReadonlyArray<NodeProps>;
  links: ReadonlyArray<LinkProps>;
  /**
   * The fill definition of each node, by index.
   */
  nodeFillDefinitions: ReadonlyArray<RechartsFillDefinition | undefined>;
};

type ItemEvents = {
  onMouseEnter: (e: MousePointer) => void;
  onMouseLeave: (e: MousePointer) => void;
  onClick: (e: MousePointer) => void;
};

function SankeyLinkItem(props: {
  link: LinkProps;
  content: SankeyLinkOptions | undefined;
  hasTheme: boolean;
  events: ItemEvents;
}): JSX.Element {
  const renderLink = createMemo(() =>
    typeof props.content === "function" ? props.content : undefined,
  );
  const svgProps = createMemo(() =>
    svgPropertiesNoEvents(
      omit(
        {
          ...(props.hasTheme ? undefined : legacyLinkStyles),
          strokeWidth: props.link.linkWidth,
          ...props.link,
        },
        "targetX",
        "targetY",
      ),
    ),
  );
  return (
    <Show
      when={renderLink()}
      fallback={
        <Layer>
          <path
            d={`
          M${props.link.sourceX},${props.link.sourceY}
          C${props.link.sourceControlX},${props.link.sourceY} ${props.link.targetControlX},${props.link.targetY} ${props.link.targetX},${props.link.targetY}
        `}
            fill="none"
            {...svgProps()}
            class={["recharts-sankey-link", props.link.class]}
            {...props.events}
          />
        </Layer>
      }
    >
      {(render) => (
        <Layer
          onMouseEnter={props.events.onMouseEnter}
          onMouseLeave={props.events.onMouseLeave}
          onClick={props.events.onClick}
        >
          {render()(props.link)}
        </Layer>
      )}
    </Show>
  );
}

function SankeyNodeItem(props: {
  node: NodeProps;
  /** The fill definition of the node, if it paints with one. It gets the color of the node. */
  fillDefinition: RechartsFillDefinition | undefined;
  content: SankeyNodeOptions | undefined;
  hasTheme: boolean;
  events: ItemEvents;
}): JSX.Element {
  const renderNode = createMemo(() =>
    typeof props.content === "function" ? props.content : undefined,
  );
  const rectangleProps = createMemo<RectangleProps>(() => {
    const definition = props.fillDefinition;
    return {
      ...(props.hasTheme ? undefined : legacyNodeStyles),
      ...svgPropertiesNoEventsKeepCase({ ...props.node }),
      ...(definition == null
        ? undefined
        : { fill: { color: getRenderedNodeFill(props.node, props.hasTheme), definition } }),
    };
  });
  return (
    <Show
      when={renderNode()}
      fallback={
        <Layer>
          <Rectangle
            {...rectangleProps()}
            class={["recharts-sankey-node", props.node.class]}
            {...props.events}
          />
        </Layer>
      }
    >
      {(render) => (
        <Layer
          onMouseEnter={props.events.onMouseEnter}
          onMouseLeave={props.events.onMouseLeave}
          onClick={props.events.onClick}
        >
          {render()(props.node)}
        </Layer>
      )}
    </Show>
  );
}

/**
 * One label per node. The entry value is the node name read through `nameKey`, so labels honor the
 * same accessor as the tooltip. The entry fill is the fill the node renders with,
 * so a label without an explicit fill inherits the color of its node.
 *
 * A label that is drawn on top of a node swallows the hover and the click of that node, so the labels
 * of a Sankey do not take pointer events. A `pointerEvents` on the LabelList wins over the entry.
 */
function getNodeLabelEntry(
  nodeProps: NodeProps,
  nameKey: DataKey<unknown>,
  hasTheme: boolean,
): CartesianLabelListEntry & { pointerEvents: string } {
  const viewBox: TrapezoidViewBox = {
    x: nodeProps.x,
    y: nodeProps.y,
    width: nodeProps.width,
    lowerWidth: nodeProps.width,
    upperWidth: nodeProps.width,
    height: nodeProps.height,
  };
  return {
    ...viewBox,
    value: getValueByDataKey(nodeProps.payload, nameKey, ""),
    payload: nodeProps.payload,
    parentViewBox: undefined,
    viewBox,
    fill: getRenderedNodeFill(nodeProps, hasTheme),
    pointerEvents: "none",
  };
}

const SankeyImpl = (props: { chartProps: ResolvedSankeyProps; id: string }): JSX.Element => {
  const store = useAppStore();
  const width = useChartWidth();
  const height = useChartHeight();
  const theme = useRechartsTheme();
  const hasTheme = createMemo(() => theme() != null);
  const themeFillObjects = useThemeFillObjects();

  const size = createMemo<{ width: number; height: number } | undefined>(() => {
    const w = width();
    const h = height();
    const { data } = props.chartProps;
    return isPositiveNumber(w) && isPositiveNumber(h) && data?.links && data.nodes
      ? { width: w, height: h }
      : undefined;
  });

  // The layout is expensive, and it does not depend on styles.
  const computed = createMemo(() => {
    const chartSize = size();
    if (chartSize == null) {
      return { nodes: [], links: [] };
    }
    const { data, margin, iterations, nodeWidth, nodePadding, sort, verticalAlign, align } =
      props.chartProps;
    return computeData({
      data,
      width: chartSize.width - (margin.left ?? 0) - (margin.right ?? 0),
      height: chartSize.height - (margin.top ?? 0) - (margin.bottom ?? 0),
      iterations,
      nodeWidth,
      nodePadding,
      sort,
      verticalAlign,
      align,
    });
  });

  const layout = createMemo<SankeyLayout>(() => {
    const { data, margin, node, link, linkCurvature } = props.chartProps;
    const themeGraphicalItems = getColorGraphicalItems(theme()?.graphicalItems);
    const top = margin.top || 0;
    const left = margin.left || 0;
    const nodeFillDefinitions: Array<RechartsFillDefinition | undefined> = [];
    const nodes = computed().nodes.map((n, i) => {
      const { themeStyles, ownStyles, fillDefinition } = resolveNodeStyles(
        themeGraphicalItems,
        themeFillObjects(),
        data.nodes[i],
        i,
        node,
      );
      nodeFillDefinitions.push(fillDefinition);
      return buildNodeProps({ node: n, nodeContent: node, i, top, left, themeStyles, ownStyles });
    });
    const links = computed()
      .links.map((l, i) => {
        const { themeStyles, ownStyles } = resolveLinkStyles(
          themeGraphicalItems,
          data.links[i],
          nodes[l.source],
        );
        return buildLinkProps({
          link: l,
          nodes: computed().nodes,
          i,
          top,
          left,
          linkContent: link,
          linkCurvature,
          themeStyles,
          ownStyles,
        });
      })
      .filter(isNotNil);
    return { nodes, links, nodeFillDefinitions };
  });

  // Publish the computed data so the tooltip searcher can resolve node-/link-N.
  createEffect(
    () => ({ nodes: layout().nodes, links: layout().links }),
    (computedData) => store?.actions.chartData.setComputedData(computedData),
  );

  const labelListEntries = createMemo(
    () =>
      layout().nodes.map((node) => getNodeLabelEntry(node, props.chartProps.nameKey, hasTheme())),
    { lazy: true },
  );

  const createItemEvents = (
    type: SankeyElementType,
    getItem: () => NodeProps | LinkProps,
    getActiveCoordinate: () => Coordinate,
    position: number,
  ): ItemEvents => {
    const getActivePayload = () => ({
      activeIndex: `${type}-${position}`,
      activeDataKey: props.chartProps.dataKey,
      activeCoordinate: getActiveCoordinate(),
      activeGraphicalItemId: props.id,
    });
    return {
      onMouseEnter: (e) => {
        store?.actions.tooltip.setActiveMouseOverItemIndex(getActivePayload());
        props.chartProps.onMouseEnter?.(getItem(), type, e);
      },
      onMouseLeave: (e) => {
        store?.actions.tooltip.mouseLeaveItem();
        props.chartProps.onMouseLeave?.(getItem(), type, e);
      },
      onClick: (e) => {
        store?.actions.tooltip.setActiveClickItemIndex(getActivePayload());
        props.chartProps.onClick?.(getItem(), type, e);
      },
    };
  };

  const surfaceProps = createMemo(() => {
    const svgProps = omit(props.chartProps, "children", "class", "style", "id");
    const { accessibilityLayer, role, tabIndex } = props.chartProps;
    return {
      ...svgPropertiesNoEventsKeepCase({ ...svgProps }),
      role: typeof role === "string" ? role : accessibilityLayer ? "application" : undefined,
      tabIndex: typeof tabIndex === "number" ? tabIndex : accessibilityLayer ? 0 : undefined,
    } as const;
  });

  return (
    <Show when={size()}>
      {(s) => (
        <Surface
          {...surfaceProps()}
          title={props.chartProps.title}
          desc={props.chartProps.desc}
          width={s().width}
          height={s().height}
        >
          <AllZIndexPortals isPanorama={false}>
            <CartesianLabelListContextProvider value={labelListEntries}>
              {props.chartProps.children}
              <Layer class="recharts-sankey-links">
                <For each={layout().links} keyed={false}>
                  {(link, i) => (
                    <SankeyLinkItem
                      link={link()}
                      content={props.chartProps.link}
                      hasTheme={hasTheme()}
                      events={createItemEvents(
                        "link",
                        link,
                        () => getLinkCoordinateOfTooltip(link()),
                        i,
                      )}
                    />
                  )}
                </For>
              </Layer>
              <Layer class="recharts-sankey-nodes">
                <For each={layout().nodes} keyed={false}>
                  {(node, i) => (
                    <SankeyNodeItem
                      node={node()}
                      fillDefinition={layout().nodeFillDefinitions[i]}
                      content={props.chartProps.node}
                      hasTheme={hasTheme()}
                      events={createItemEvents(
                        "node",
                        node,
                        () => getNodeCoordinateOfTooltip(node()),
                        i,
                      )}
                    />
                  )}
                </For>
              </Layer>
              <LabelListFromLabelProp label={props.chartProps.label} pointerEvents="none" />
            </CartesianLabelListContextProvider>
          </AllZIndexPortals>
        </Surface>
      )}
    </Show>
  );
};

/**
 * Flow diagram in which the width of the arrows is proportional to the flow rate.
 * It is typically used to visualize energy or material or cost transfers between processes.
 *
 * @consumes ResponsiveContainerContext
 * @provides TooltipEntrySettings
 * @public
 */
export const Sankey = (outsideProps: SankeyProps): JSX.Element => {
  const props = resolveDefaultProps(outsideProps, sankeyDefaultProps);
  const id = useUniqueId("recharts-sankey", () => props.id);
  const tooltipEntrySettings = createMemo<TooltipPayloadConfiguration>(() => ({
    dataDefinedOnItem: props.data,
    getPosition: noop,
    settings: {
      stroke: props.stroke,
      strokeWidth: props.strokeWidth,
      fill: props.fill,
      dataKey: props.dataKey,
      name: props.name,
      nameKey: props.nameKey,
      hide: false,
      type: undefined,
      color: props.fill,
      unit: "",
      graphicalItemId: id,
    },
  }));
  return (
    <RechartsStoreProvider
      preloadedState={{ options: sankeyOptions } satisfies Partial<RechartsRootState>}
    >
      <ReportChartMargin margin={props.margin} />
      <ReportEventSettings
        throttleDelay={props.throttleDelay}
        throttledEvents={props.throttledEvents}
      />
      <RechartsWrapper
        class={props.class}
        style={props.style}
        width={props.width}
        height={props.height}
        responsive={props.responsive}
      >
        <SetTooltipEntrySettings tooltipEntrySettings={tooltipEntrySettings()} />
        <SankeyImpl chartProps={props} id={id} />
      </RechartsWrapper>
    </RechartsStoreProvider>
  );
};

Sankey.displayName = "Sankey";
