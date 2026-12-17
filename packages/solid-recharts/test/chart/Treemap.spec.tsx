// Ported from recharts 3.11.3 test/chart/Treemap.spec.tsx.
//
// `flush()` because the chart size is reported via an effect before the layout computes, and because
// writes are batched. The element form of `content` and `label` is N/A (no cloneElement).
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { type ComponentProps, createEffect, createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { render, fireEvent, screen, within } from "@solidjs/testing-library";
import { LabelList, RechartsThemeProvider, Tooltip, Treemap, XAxis, YAxis } from "../../src";
import type { Props as LabelProps } from "../../src/component/Label";
import { getTooltip, showTooltip } from "../component/Tooltip/tooltipTestHelpers";
import { treemapNodeChartMouseHoverTooltipSelector } from "../component/Tooltip/tooltipMouseHoverSelectors";
import {
  type TreemapNode,
  addToTreemapNodeIndex,
  computeNode,
  treemapPayloadSearcher,
} from "../../src/chart/Treemap";
import {
  useChartHeight,
  useChartWidth,
  useMargin,
  useViewBox,
} from "../../src/context/chartLayoutContext";
import { exampleTreemapData } from "../_data";
import { assertNotNull } from "../helper/assertNotNull";
import { mockTouchingElement } from "../helper/mockTouchingElement";

const siblingGapData = [
  { name: "Left", value: 100 },
  { name: "Right", value: 100 },
];

/** Renders, and lets the chart size and the label measurements settle. */
function renderChart(chart: () => JSX.Element): ReturnType<typeof render> {
  const result = render(chart);
  flush();
  return result;
}

const data = [
  {
    name: "A",
    children: [
      { name: "U", value: 12490887132 },
      { name: "V", value: 10772738863 },
      { name: "W", value: 8236223813 },
    ],
  },
  { name: "B", value: 12490887132 },
  { name: "C", value: 10772738863 },
  { name: "D", value: 8236223813 },
  { name: "E", value: 6583448127 },
  { name: "F", value: 5834718183 },
];

describe("<Treemap />", () => {
  it.each([
    {
      description: "node names by default",
      dataKey: undefined,
      expected: ["Tile: Left", "Tile: Right"],
    },
    {
      description: "names from the payload",
      dataKey: "name",
      expected: ["Tile: Left", "Tile: Right"],
    },
    {
      description: "values from the payload",
      dataKey: "value",
      expected: ["Tile: 100", "Tile: 100"],
    },
  ])("renders explicit LabelList with $description", ({ dataKey, expected }) => {
    const { container } = renderChart(() => (
      <Treemap
        width={400}
        height={250}
        data={siblingGapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        label={false}
      >
        <LabelList dataKey={dataKey} formatter={(value) => `Tile: ${value}`} fill="black" />
      </Treemap>
    ));

    const labels = container.querySelectorAll(".recharts-label-list .recharts-label");

    // Explicit labels work even when automatic labels are disabled.
    // Only data tiles receive labels, not the synthetic root.
    expect(labels).toHaveLength(2);
    expect(Array.from(labels, (label) => label.textContent)).toEqual(expected);
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(3);
  });

  it("updates explicit LabelList entries after navigating into a nested tile", () => {
    const { container } = renderChart(() => (
      <Treemap
        width={400}
        height={250}
        data={[
          {
            name: "Group",
            children: [{ name: "Child", value: 100 }],
          },
        ]}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
        label={false}
      >
        <LabelList fill="black" />
      </Treemap>
    ));

    const readLabels = () =>
      Array.from(
        container.querySelectorAll(".recharts-label-list .recharts-label"),
        (label) => label.textContent,
      );

    // Descendants are not labelled until their level is displayed.
    expect(readLabels()).toEqual(["Group"]);

    const groupTile = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    assertNotNull(groupTile);
    fireEvent.click(groupTile);
    flush();

    expect(readLabels()).toEqual(["Child"]);
  });

  it("updates built-in label visibility when the label prop changes", () => {
    const props = {
      width: 400,
      height: 250,
      data: siblingGapData,
      isAnimationActive: false,
      nameKey: "name",
      dataKey: "value",
    };

    const [label, setLabel] = createSignal<boolean | undefined>(undefined);
    const { container } = renderChart(() => <Treemap {...props} label={label()} />);
    const queryByText = (text: string) => within(container).queryByText(text);

    // Default labels remain visible.
    expect(queryByText("Left")).toBeInTheDocument();
    expect(queryByText("Right")).toBeInTheDocument();

    setLabel(false);
    flush();

    // Hiding labels must not remove the tiles.
    expect(queryByText("Left")).not.toBeInTheDocument();
    expect(queryByText("Right")).not.toBeInTheDocument();
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(3);

    setLabel(true);
    flush();

    // Labels can be enabled again without changing the data.
    expect(queryByText("Left")).toBeInTheDocument();
    expect(queryByText("Right")).toBeInTheDocument();
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(3);
  });

  it("renders one rectangle per node (implicit root + every data node)", () => {
    const { container } = render(() => <Treemap width={500} height={250} data={data} />);
    flush();

    // root(1) + 6 top-level (A..F) + 3 nested (U,V,W under A) = 10.
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(10);
  });

  it("nests children by depth (depth-1 wraps depth-2 rects)", () => {
    const { container } = render(() => <Treemap width={500} height={250} data={data} />);
    flush();

    expect(container.querySelector(".recharts-treemap-depth-0")).not.toBeNull();
    expect(container.querySelectorAll(".recharts-treemap-depth-1").length).toBeGreaterThan(0);
    // "A" has children → there are depth-2 rects (U/V/W).
    expect(container.querySelectorAll(".recharts-treemap-depth-2")).toHaveLength(3);
  });

  it("tiles the full chart area at the root and packs children within it", () => {
    const { container } = render(() => <Treemap width={500} height={250} data={data} />);
    flush();

    const rootRect = container.querySelector(".recharts-treemap-depth-0 .recharts-rectangle");
    expect(rootRect).not.toBeNull();
    // The root rect spans the whole surface.
    expect(Number(rootRect!.getAttribute("width"))).toBeCloseTo(500, 0);
    expect(Number(rootRect!.getAttribute("height"))).toBeCloseTo(250, 0);
  });

  it("fires onClick with the clicked leaf node (flat mode gates onClick to leaves)", () => {
    const onClick = vi.fn();
    const { container } = render(() => (
      <Treemap width={500} height={250} data={data} onClick={onClick} />
    ));
    flush();

    // In flat mode recharts only fires onClick on leaf nodes. "A" has children, so
    // click the tile of the leaf "B". The nested tiles of "A" come before it.
    const leafRect = container
      .querySelectorAll(".recharts-treemap-depth-1")[1]!
      .querySelector(".recharts-rectangle")!;
    fireEvent.click(leafRect);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]![0]).toMatchObject({ name: "B", depth: 1 });
  });

  it("renders a custom node via the content render prop (replacing the default rect)", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={data}
        content={(node) => <circle class="custom-node" data-name={node.name} />}
      />
    ));
    flush();

    // No default rects; one custom circle per node (root + 6 + 3 = 10).
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(0);
    expect(container.querySelectorAll("circle.custom-node")).toHaveLength(10);
    // The render prop received the node (its name is forwarded).
    expect(container.querySelector("circle.custom-node[data-name='A']")).not.toBeNull();
  });

  it("still dispatches clicks with custom content (handlers are on the node layer)", () => {
    const onClick = vi.fn();
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={data}
        onClick={onClick}
        content={(node) => <circle class="custom-node" data-name={node.name} />}
      />
    ));
    flush();

    // Leaf "B" (flat mode gates onClick to leaves).
    fireEvent.click(container.querySelector("circle.custom-node[data-name='B']")!);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]![0]).toMatchObject({ name: "B" });
  });

  it("renders 24 rectangles in simple (flat) TreemapChart", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
      />
    ));
    flush();

    // root(1) + 20 top-level (A..T) + 3 nested (U,V,W under A) = 24.
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(24);
  });

  it("renders 21 rectangles in nest TreemapChart (root + direct children only)", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    // root(1) + 20 top-level (A..T); nested U/V/W are NOT shown until you drill in.
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(21);
  });

  it("uses the same drawing height for nest layout and surface", () => {
    const chartHeight = 250;
    const { container } = render(() => (
      <Treemap
        width={500}
        height={chartHeight}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    const depth0Rect = container.querySelector(".recharts-treemap-depth-0 .recharts-rectangle");
    assertNotNull(depth0Rect);
    // nest mode subtracts the 30px breadcrumb strip.
    expect(depth0Rect.getAttribute("height")).toBe(String(chartHeight - 30));
  });
});

describe("<Treemap /> nest navigation", () => {
  it("navigates through nested nodes correctly", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(21);
    expect(container.querySelectorAll(".recharts-treemap-depth-1")).toHaveLength(20);

    const nodeWithChildren = screen.getByText("A");
    fireEvent.click(nodeWithChildren);
    flush();

    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(4);
    expect(container.querySelectorAll(".recharts-treemap-depth-1")).toHaveLength(3);
    expect(within(container).getByText("U")).toBeInTheDocument();
  });

  it("breadcrumb navigation allows going back to root", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    const initialNodeCount = container.querySelectorAll(".recharts-rectangle").length;
    expect(initialNodeCount).toBeGreaterThan(4);

    fireEvent.click(screen.getByText("A"));
    flush();

    expect(container.querySelectorAll(".recharts-rectangle").length).toBeLessThan(initialNodeCount);

    const breadcrumbWrapper = container.querySelector(".recharts-treemap-nest-index-wrapper");
    expect(breadcrumbWrapper).toBeInTheDocument();

    const rootBreadcrumb = breadcrumbWrapper?.querySelector(".recharts-treemap-nest-index-box");
    expect(rootBreadcrumb).toBeInTheDocument();
    assertNotNull(rootBreadcrumb);
    fireEvent.click(rootBreadcrumb);
    flush();

    expect(container.querySelectorAll(".recharts-rectangle").length).toBe(initialNodeCount);
  });

  test("keeps the same breadcrumb elements across re-renders", () => {
    const props = {
      dataKey: "value",
      height: 250,
      isAnimationActive: false,
      nameKey: "name",
      type: "nest" as const,
      width: 500,
    };
    const [chartData, setChartData] =
      createSignal<ComponentProps<typeof Treemap>["data"]>(exampleTreemapData);
    const [fill, setFill] = createSignal<string | undefined>(undefined);
    const { container } = renderChart(() => (
      <Treemap {...props} data={chartData()} fill={fill()} />
    ));

    fireEvent.click(screen.getByText("A"));
    flush();

    const before = Array.from(container.querySelectorAll(".recharts-treemap-nest-index-box"));
    expect(before).toHaveLength(2);

    setFill("gold");
    flush();

    const after = Array.from(container.querySelectorAll(".recharts-treemap-nest-index-box"));
    expect(after).toHaveLength(2);
    // The chart must reuse the nodes rather than unmounting and recreating them: a breadcrumb that is
    // replaced between mousedown and mouseup never receives the click.
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);

    // New data starts over from the top level, which is still the same element.
    setChartData(siblingGapData);
    flush();
    const reset = Array.from(container.querySelectorAll(".recharts-treemap-nest-index-box"));
    expect(reset).toHaveLength(1);
    expect(reset[0]).toBe(before[0]);
  });

  it("clicking the current root cell in nest mode does not drill repeatedly", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    fireEvent.click(screen.getByText("A"));
    flush();

    const breadcrumbCountBefore = container.querySelectorAll(
      ".recharts-treemap-nest-index-box",
    ).length;
    const currentRootCell = container.querySelector(
      ".recharts-treemap-depth-0 .recharts-rectangle",
    );
    assertNotNull(currentRootCell);

    fireEvent.click(currentRootCell);
    flush();

    const breadcrumbCountAfter = container.querySelectorAll(
      ".recharts-treemap-nest-index-box",
    ).length;
    expect(breadcrumbCountAfter).toBe(breadcrumbCountBefore);
  });

  it("does not render the drill-down arrow on the current root cell in nest mode", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    fireEvent.click(screen.getByText("A"));
    flush();

    const rootLayer = container.querySelector(".recharts-treemap-depth-0");
    assertNotNull(rootLayer);
    expect(rootLayer.querySelector(".recharts-polygon")).not.toBeInTheDocument();
  });

  it("renders custom nestIndexContent when provided as function", () => {
    const customContent = vi.fn((item: TreemapNode, i: number) => (
      <span data-testid={`breadcrumb-${i}`}>Custom: {item.name || "root"}</span>
    ));

    render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
        nestIndexContent={customContent}
      />
    ));
    flush();

    fireEvent.click(screen.getByText("A"));
    flush();

    expect(customContent).toHaveBeenCalled();
    expect(screen.getByTestId("breadcrumb-0")).toBeInTheDocument();
    expect(screen.getByTestId("breadcrumb-1")).toBeInTheDocument();
  });

  it("clicking leaf nodes in nest mode does not navigate", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={exampleTreemapData}
        isAnimationActive={false}
        nameKey="name"
        dataKey="value"
        type="nest"
      />
    ));
    flush();

    const initialNodeCount = container.querySelectorAll(".recharts-rectangle").length;

    fireEvent.click(screen.getByText("A"));
    flush();

    const nestedNodeCount = container.querySelectorAll(".recharts-rectangle").length;
    expect(nestedNodeCount).toBeLessThan(initialNodeCount);

    // "U" is a leaf — clicking it should not drill further.
    fireEvent.click(screen.getByText("U"));
    flush();

    expect(container.querySelectorAll(".recharts-rectangle").length).toBe(nestedNodeCount);
  });
});

describe("<Treemap /> mouse events", () => {
  const mouseData = [
    { name: "A", size: 24593 },
    { name: "B", size: 1302 },
    { name: "C", size: 652 },
    { name: "D", size: 636 },
    { name: "E", size: 6703 },
  ];

  it("renders a treemap with basic data", () => {
    const { container } = render(() => (
      <Treemap width={500} height={250} data={mouseData} nameKey="name" dataKey="size" />
    ));
    flush();

    expect(container.querySelectorAll(".recharts-treemap-depth-1")).toHaveLength(mouseData.length);
  });

  it("should call onMouseEnter with correct arguments", () => {
    const onMouseEnter = vi.fn();
    const onMouseLeave = vi.fn();
    const onClick = vi.fn();

    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={mouseData}
        nameKey="name"
        dataKey="size"
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={onClick}
        isAnimationActive={false}
      />
    ));
    flush();

    const firstNode = container.querySelectorAll(".recharts-treemap-depth-1 g")[0]!;
    expect(firstNode).toBeInTheDocument();

    fireEvent.mouseEnter(firstNode);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);
    expect(onMouseEnter.mock.calls[0]).toHaveLength(2);
    const arg1 = onMouseEnter.mock.calls[0]![0];
    const expectedTreemapNode: TreemapNode = {
      id: expect.stringMatching(/^recharts-treemap-+/),
      width: 363,
      height: 250,
      name: "A",
      size: 24593,
      children: null,
      value: 24593,
      depth: 1,
      index: 0,
      tooltipIndex: "children[0]",
      area: 90719.61872159594,
      x: 0,
      y: 0,
      root: {
        children: [
          {
            name: "A",
            size: 24593,
            children: null,
            value: 24593,
            depth: 1,
            index: 0,
            tooltipIndex: "children[0]",
            area: 90719.61872159594,
            x: 0,
            y: 0,
            width: 363,
            height: 250,
          },
          {
            name: "B",
            size: 1302,
            children: null,
            value: 1302,
            depth: 1,
            index: 1,
            tooltipIndex: "children[1]",
            area: 4802.868441244172,
            x: 363,
            y: 0,
            height: 70,
            width: 69,
          },
          {
            name: "C",
            size: 652,
            children: null,
            value: 652,
            depth: 1,
            index: 2,
            tooltipIndex: "children[2]",
            area: 2405.1230596706605,
            x: 432,
            y: 0,
            height: 70,
            width: 34,
          },
          {
            name: "D",
            size: 636,
            children: null,
            value: 636,
            depth: 1,
            index: 3,
            tooltipIndex: "children[3]",
            area: 2346.1016348934663,
            x: 466,
            y: 0,
            height: 70,
            width: 34,
          },
          {
            name: "E",
            size: 6703,
            children: null,
            value: 6703,
            depth: 1,
            index: 4,
            tooltipIndex: "children[4]",
            area: 24726.28814259576,
            x: 363,
            y: 70,
            height: 180,
            width: 137,
          },
        ],
        x: 0,
        y: 0,
        width: 500,
        height: 250,
        name: "",
        value: 33886,
        depth: 0,
        index: 0,
        tooltipIndex: "",
      },
    };
    expect(arg1).toEqual(expectedTreemapNode);
    const arg2 = onMouseEnter.mock.calls[0]![1];
    expect(arg2.type).toBe("mouseenter");
    expect(arg2.target).toBeInstanceOf(SVGElement);
    expect(arg2.target.tagName).toBe("g");
    expect(arg2.target.classList.toString()).toEqual("recharts-layer");

    expect(onMouseLeave).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("should call onMouseLeave when moving between nodes", () => {
    const onMouseLeave = vi.fn();
    const onMouseEnter = vi.fn();

    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={mouseData}
        nameKey="name"
        dataKey="size"
        onMouseLeave={onMouseLeave}
        onMouseEnter={onMouseEnter}
        isAnimationActive={false}
      />
    ));
    flush();

    // `mouseenter` does not bubble in the DOM, so the events go to the layer of each tile.
    const nodes = container.querySelectorAll(".recharts-treemap-depth-1 > g");
    expect(nodes[0]).toBeInTheDocument();
    expect(nodes[1]).toBeInTheDocument();

    fireEvent.mouseEnter(nodes[0]!);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(nodes[0]!);
    expect(onMouseLeave).toHaveBeenCalledTimes(1);

    fireEvent.mouseEnter(nodes[1]!);
    expect(onMouseEnter).toHaveBeenCalledTimes(2);
    expect(onMouseLeave).toHaveBeenCalledTimes(1);

    expect(onMouseLeave.mock.calls[0]).toHaveLength(2);
    const arg1 = onMouseLeave.mock.calls[0]![0];
    const expectedTreemapNode: TreemapNode = {
      id: expect.stringMatching(/^recharts-treemap-+/),
      width: 363,
      height: 250,
      name: "A",
      size: 24593,
      children: null,
      value: 24593,
      depth: 1,
      index: 0,
      tooltipIndex: "children[0]",
      area: 90719.61872159594,
      x: 0,
      y: 0,
      root: {
        children: [
          {
            name: "A",
            size: 24593,
            children: null,
            value: 24593,
            depth: 1,
            index: 0,
            tooltipIndex: "children[0]",
            area: 90719.61872159594,
            x: 0,
            y: 0,
            width: 363,
            height: 250,
          },
          {
            name: "B",
            size: 1302,
            children: null,
            value: 1302,
            depth: 1,
            index: 1,
            tooltipIndex: "children[1]",
            area: 4802.868441244172,
            x: 363,
            y: 0,
            height: 70,
            width: 69,
          },
          {
            name: "C",
            size: 652,
            children: null,
            value: 652,
            depth: 1,
            index: 2,
            tooltipIndex: "children[2]",
            area: 2405.1230596706605,
            x: 432,
            y: 0,
            height: 70,
            width: 34,
          },
          {
            name: "D",
            size: 636,
            children: null,
            value: 636,
            depth: 1,
            index: 3,
            tooltipIndex: "children[3]",
            area: 2346.1016348934663,
            x: 466,
            y: 0,
            height: 70,
            width: 34,
          },
          {
            name: "E",
            size: 6703,
            children: null,
            value: 6703,
            depth: 1,
            index: 4,
            tooltipIndex: "children[4]",
            area: 24726.28814259576,
            x: 363,
            y: 70,
            height: 180,
            width: 137,
          },
        ],
        x: 0,
        y: 0,
        width: 500,
        height: 250,
        name: "",
        value: 33886,
        depth: 0,
        index: 0,
        tooltipIndex: "",
      },
    };
    expect(arg1).toEqual(expectedTreemapNode);
    const arg2 = onMouseLeave.mock.calls[0]![1];
    expect(arg2.type).toBe("mouseleave");
    expect(arg2.target).toBeInstanceOf(SVGElement);
    expect(arg2.target.tagName).toBe("g");
    expect(arg2.target.classList.toString()).toEqual("recharts-layer");
  });

  it("should call onClick with correct arguments", () => {
    const onClick = vi.fn();
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={mouseData}
        nameKey="name"
        dataKey="size"
        onClick={onClick}
        isAnimationActive={false}
      />
    ));
    flush();

    const firstNode = container.querySelectorAll(".recharts-treemap-depth-1 g")[0]!;
    expect(firstNode).toBeInTheDocument();

    fireEvent.click(firstNode);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]).toHaveLength(1);
    const arg1 = onClick.mock.calls[0]![0];
    const expectedTreemapNode: TreemapNode = {
      id: expect.stringMatching(/^recharts-treemap-+/),
      width: 363,
      height: 250,
      name: "A",
      size: 24593,
      children: null,
      value: 24593,
      depth: 1,
      index: 0,
      tooltipIndex: "children[0]",
      area: 90719.61872159594,
      x: 0,
      y: 0,
      root: {
        children: [
          {
            name: "A",
            size: 24593,
            children: null,
            value: 24593,
            depth: 1,
            index: 0,
            tooltipIndex: "children[0]",
            area: 90719.61872159594,
            x: 0,
            y: 0,
            width: 363,
            height: 250,
          },
          {
            name: "B",
            size: 1302,
            children: null,
            value: 1302,
            depth: 1,
            index: 1,
            tooltipIndex: "children[1]",
            area: 4802.868441244172,
            x: 363,
            y: 0,
            height: 70,
            width: 69,
          },
          {
            name: "C",
            size: 652,
            children: null,
            value: 652,
            depth: 1,
            index: 2,
            tooltipIndex: "children[2]",
            area: 2405.1230596706605,
            x: 432,
            y: 0,
            height: 70,
            width: 34,
          },
          {
            name: "D",
            size: 636,
            children: null,
            value: 636,
            depth: 1,
            index: 3,
            tooltipIndex: "children[3]",
            area: 2346.1016348934663,
            x: 466,
            y: 0,
            height: 70,
            width: 34,
          },
          {
            name: "E",
            size: 6703,
            children: null,
            value: 6703,
            depth: 1,
            index: 4,
            tooltipIndex: "children[4]",
            area: 24726.28814259576,
            x: 363,
            y: 70,
            height: 180,
            width: 137,
          },
        ],
        x: 0,
        y: 0,
        width: 500,
        height: 250,
        name: "",
        value: 33886,
        depth: 0,
        index: 0,
        tooltipIndex: "",
      },
    };
    expect(arg1).toEqual(expectedTreemapNode);
  });

  it("should not call touch event handlers", () => {
    mockTouchingElement("0", "size");
    const onTouchMove = vi.fn();
    const onTouchEnd = vi.fn();
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={mouseData}
        nameKey="name"
        dataKey="size"
        // @ts-expect-error Treemap does not fire external touch events; it activates Tooltip internally.
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        isAnimationActive={false}
      />
    ));
    flush();

    const firstNode = container.querySelectorAll(".recharts-treemap-depth-1 g")[0]!;
    expect(firstNode).toBeInTheDocument();

    fireEvent.touchMove(firstNode, { touches: [{ clientX: 200, clientY: 200 }] });
    expect(onTouchMove).toHaveBeenCalledTimes(0);
  });
});

describe("with Tooltip trigger=hover", () => {
  it("should display Tooltip on mouse enter on a Node and hide it on mouse leave", () => {
    const { container } = render(() => (
      <Treemap width={1000} height={500} data={exampleTreemapData}>
        <Tooltip trigger="hover" />
      </Treemap>
    ));
    flush();

    const tooltip = getTooltip(container);
    expect(tooltip).not.toBeVisible();

    const tooltipTriggerElement = showTooltip(container, treemapNodeChartMouseHoverTooltipSelector);

    expect(tooltip).toBeVisible();

    fireEvent.mouseOut(tooltipTriggerElement);

    expect(tooltip).not.toBeVisible();
  });

  it("should display/hide Tooltip on mouse enter/leave when custom content is passed as a function", () => {
    const { container } = render(() => (
      <Treemap
        width={1000}
        height={500}
        data={exampleTreemapData}
        content={(props) => {
          const { depth, x, y, width, height, index, name } = props;

          return (
            <g>
              <rect
                x={x}
                y={y}
                width={width}
                height={height}
                style={{
                  fill: "#111",
                  stroke: "#fff",
                  "stroke-width": 2 / (depth + 1e-10),
                  "stroke-opacity": 1 / (depth + 1e-10),
                }}
                // needed for unit tests to find the tooltip
                class="recharts-rectangle"
              />
              {depth === 1 ? (
                <text
                  x={x + width / 2}
                  y={y + height / 2 + 7}
                  text-anchor="middle"
                  fill="#fff"
                  font-size="14"
                >
                  {name}
                </text>
              ) : null}
              {depth === 1 ? (
                <text x={x + 4} y={y + 18} fill="#fff" font-size="16" fill-opacity="0.9">
                  {index + 1}
                </text>
              ) : null}
            </g>
          );
        }}
      >
        <Tooltip trigger="hover" />
      </Treemap>
    ));
    flush();

    const tooltip = getTooltip(container);
    expect(tooltip).not.toBeVisible();

    const tooltipTriggerElement = showTooltip(container, treemapNodeChartMouseHoverTooltipSelector);

    expect(tooltip).toBeVisible();

    fireEvent.mouseOut(tooltipTriggerElement);

    expect(tooltip).not.toBeVisible();
  });

  it("should not display Tooltip when clicking on a Node", () => {
    const { container } = render(() => (
      <Treemap width={1000} height={500} data={exampleTreemapData}>
        <Tooltip trigger="hover" />
      </Treemap>
    ));
    flush();

    const tooltip = getTooltip(container);
    const tooltipTriggerElement = container.querySelector(
      treemapNodeChartMouseHoverTooltipSelector,
    );
    assertNotNull(tooltipTriggerElement);
    expect(tooltip).not.toBeVisible();

    fireEvent.click(tooltipTriggerElement);

    expect(tooltip).not.toBeVisible();
  });
});

describe("with Tooltip trigger=click", () => {
  it("should display Tooltip on mouse enter on a Node and keep it on mouse leave", () => {
    const { container } = render(() => (
      <Treemap width={1000} height={500} data={exampleTreemapData}>
        <Tooltip trigger="click" />
      </Treemap>
    ));
    flush();

    const tooltip = getTooltip(container);
    expect(tooltip).not.toBeVisible();

    const tooltipTriggerElement = container.querySelector(
      treemapNodeChartMouseHoverTooltipSelector,
    );
    assertNotNull(tooltipTriggerElement);
    fireEvent.click(tooltipTriggerElement);
    flush();

    expect(tooltip).toBeVisible();

    fireEvent.click(tooltipTriggerElement);
    flush();

    expect(tooltip).toBeVisible();
  });

  it("should do nothing on hover over Node", () => {
    const { container } = render(() => (
      <Treemap width={1000} height={500} data={exampleTreemapData}>
        <Tooltip trigger="click" />
      </Treemap>
    ));
    flush();

    const tooltip = getTooltip(container);
    showTooltip(container, treemapNodeChartMouseHoverTooltipSelector);
    expect(tooltip).not.toBeVisible();
  });
});

describe("Treemap geometry (nodeInset / nodeGap)", () => {
  const multiLevelInsetData = [
    {
      name: "Root A",
      children: [
        {
          name: "A1",
          children: [{ name: "A1a", value: 100 }],
        },
      ],
    },
  ];

  const siblingGapData = [
    { name: "Left", value: 100 },
    { name: "Right", value: 100 },
  ];

  it("renders nested children directly on top of parent when nodeInset is not set", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={multiLevelInsetData}
        isAnimationActive={false}
        dataKey="value"
        nameKey="name"
      />
    ));
    flush();

    const depth1Rect = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    const depth2Rect = container.querySelector(".recharts-treemap-depth-2 .recharts-rectangle");
    assertNotNull(depth1Rect);
    assertNotNull(depth2Rect);

    expect(depth2Rect.getAttribute("x")).toBe(depth1Rect.getAttribute("x"));
    expect(depth2Rect.getAttribute("y")).toBe(depth1Rect.getAttribute("y"));
    expect(depth2Rect.getAttribute("width")).toBe(depth1Rect.getAttribute("width"));
    expect(depth2Rect.getAttribute("height")).toBe(depth1Rect.getAttribute("height"));
  });

  it("insets nested children when nodeInset is set", () => {
    const nodeInset = 8;
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={multiLevelInsetData}
        isAnimationActive={false}
        dataKey="value"
        nameKey="name"
        nodeInset={nodeInset}
      />
    ));
    flush();

    const depth1Rect = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    const depth2Rect = container.querySelector(".recharts-treemap-depth-2 .recharts-rectangle");
    assertNotNull(depth1Rect);
    assertNotNull(depth2Rect);

    const depth1X = Number(depth1Rect.getAttribute("x"));
    const depth1Y = Number(depth1Rect.getAttribute("y"));
    const depth1Width = Number(depth1Rect.getAttribute("width"));
    const depth1Height = Number(depth1Rect.getAttribute("height"));
    const depth2X = Number(depth2Rect.getAttribute("x"));
    const depth2Y = Number(depth2Rect.getAttribute("y"));
    const depth2Width = Number(depth2Rect.getAttribute("width"));
    const depth2Height = Number(depth2Rect.getAttribute("height"));

    expect(depth2X).toBe(depth1X + nodeInset);
    expect(depth2Y).toBe(depth1Y + nodeInset);
    expect(depth2Width).toBe(depth1Width - nodeInset * 2);
    expect(depth2Height).toBe(depth1Height - nodeInset * 2);
  });

  it("renders sibling nodes without spacing when nodeGap is not set", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={siblingGapData}
        isAnimationActive={false}
        dataKey="value"
        nameKey="name"
      />
    ));
    flush();

    const depth1Rects = container.querySelectorAll(".recharts-treemap-depth-1 .recharts-rectangle");
    expect(depth1Rects).toHaveLength(2);

    const firstRect = depth1Rects[0];
    const secondRect = depth1Rects[1];
    assertNotNull(firstRect);
    assertNotNull(secondRect);

    const firstX = Number(firstRect.getAttribute("x"));
    const firstY = Number(firstRect.getAttribute("y"));
    const firstWidth = Number(firstRect.getAttribute("width"));
    const firstHeight = Number(firstRect.getAttribute("height"));
    const secondX = Number(secondRect.getAttribute("x"));
    const secondY = Number(secondRect.getAttribute("y"));
    const secondWidth = Number(secondRect.getAttribute("width"));
    const secondHeight = Number(secondRect.getAttribute("height"));
    const gapX = Math.max(secondX - (firstX + firstWidth), firstX - (secondX + secondWidth), 0);
    const gapY = Math.max(secondY - (firstY + firstHeight), firstY - (secondY + secondHeight), 0);

    expect(Math.max(gapX, gapY)).toBe(0);
  });

  it("adds spacing between sibling nodes when nodeGap is set", () => {
    const nodeGap = 10;
    const { container } = render(() => (
      <Treemap
        width={500}
        height={250}
        data={siblingGapData}
        isAnimationActive={false}
        dataKey="value"
        nameKey="name"
        nodeGap={nodeGap}
      />
    ));
    flush();

    const depth1Rects = container.querySelectorAll(".recharts-treemap-depth-1 .recharts-rectangle");
    expect(depth1Rects).toHaveLength(2);

    const firstRect = depth1Rects[0];
    const secondRect = depth1Rects[1];
    assertNotNull(firstRect);
    assertNotNull(secondRect);

    const firstX = Number(firstRect.getAttribute("x"));
    const firstY = Number(firstRect.getAttribute("y"));
    const firstWidth = Number(firstRect.getAttribute("width"));
    const firstHeight = Number(firstRect.getAttribute("height"));
    const secondX = Number(secondRect.getAttribute("x"));
    const secondY = Number(secondRect.getAttribute("y"));
    const secondWidth = Number(secondRect.getAttribute("width"));
    const secondHeight = Number(secondRect.getAttribute("height"));
    const gapX = Math.max(secondX - (firstX + firstWidth), firstX - (secondX + secondWidth), 0);
    const gapY = Math.max(secondY - (firstY + firstHeight), firstY - (secondY + secondHeight), 0);

    expect(Math.max(gapX, gapY)).toBe(nodeGap);
  });
});

describe("Treemap layout context", () => {
  it("should set width and height and margin in state", () => {
    const sizeSpy = vi.fn();
    const viewBoxSpy = vi.fn();
    const marginSpy = vi.fn();
    const Comp = (): null => {
      const width = useChartWidth();
      const height = useChartHeight();
      const viewBox = useViewBox();
      const margin = useMargin();
      createEffect(
        () => ({ width: width(), height: height() }),
        (v) => sizeSpy(v),
      );
      createEffect(
        () => viewBox(),
        (v) => viewBoxSpy(v),
      );
      createEffect(
        () => margin(),
        (v) => marginSpy(v),
      );
      return null;
    };
    render(() => (
      <Treemap width={100} height={50}>
        <Comp />
      </Treemap>
    ));
    expect(marginSpy).toHaveBeenLastCalledWith({ bottom: 0, left: 0, right: 0, top: 0 });
    expect(sizeSpy).toHaveBeenLastCalledWith({ width: 100, height: 50 });
    expect(viewBoxSpy).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 100, height: 50 });
  });

  it("should not throw if axes are provided - they are not an allowed child", () => {
    expect(() =>
      render(() => (
        <Treemap width={100} height={50}>
          <XAxis dataKey="number" type="number" />
          <YAxis type="category" dataKey="name" />
        </Treemap>
      )),
    ).not.toThrow();
  });
});

describe("addToTreemapNodeIndex + treemapPayloadSearcher tandem", () => {
  const dummyRoot = {
    children: exampleTreemapData,
    value: 0,
    depth: 0,
    index: 0,
  };
  const computedRootNode: TreemapNode = computeNode({
    depth: 0,
    index: 0,
    node: dummyRoot,
    dataKey: "value",
    nameKey: "name",
    nestedActiveTooltipIndex: undefined,
  });
  it("should return index for root node and then look it up", () => {
    expect(computedRootNode.children?.[4]).toBeDefined();
    const activeIndex = addToTreemapNodeIndex(4);
    expect(activeIndex).toEqual("children[4]");
    expect(treemapPayloadSearcher(computedRootNode, activeIndex)).toBe(
      computedRootNode.children?.[4],
    );
  });

  it("should return index for nested node and then look it up", () => {
    const level1 = computedRootNode.children?.[0];
    assertNotNull(level1);
    const activeIndex1 = addToTreemapNodeIndex(0);
    const level2 = level1.children?.[1];
    const activeIndex2 = addToTreemapNodeIndex(1, activeIndex1);
    expect(activeIndex2).toEqual("children[0]children[1]");
    expect(level2).toBeDefined();
    expect(treemapPayloadSearcher(computedRootNode, activeIndex1)).toBe(level1);
    expect(treemapPayloadSearcher(computedRootNode, activeIndex2)).toBe(level2);
  });
});

describe("<Treemap /> shared labels", () => {
  const props = {
    width: 400,
    height: 250,
    data: siblingGapData,
    isAnimationActive: false,
    nameKey: "name",
    dataKey: "value",
  };

  function readLabels(container: Element) {
    return Array.from(container.querySelectorAll(".recharts-label-list .recharts-label"));
  }

  it("renders default names through LabelList without a synthetic-root label", () => {
    const { container } = renderChart(() => <Treemap {...props} />);
    expect(readLabels(container).map((label) => label.textContent)).toEqual(["Left", "Right"]);
    expect(container.querySelectorAll(".recharts-rectangle")).toHaveLength(3);
  });

  it("supports object labels with dataKey, formatter, position and explicit fill", () => {
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        label={{
          dataKey: "value",
          formatter: (value) => `Value: ${String(value)}`,
          position: "inside",
          fill: "purple",
        }}
      />
    ));
    expect(readLabels(container).map((label) => label.textContent)).toEqual([
      "Value: 100",
      "Value: 100",
    ]);
    expect(readLabels(container).map((label) => label.getAttribute("fill"))).toEqual([
      "purple",
      "purple",
    ]);
  });

  it("supports function labels with values and calculated view boxes", () => {
    const custom = vi.fn(({ x, y, value }: LabelProps) => (
      <text x={x} y={y} data-testid="custom-label">
        {value}
      </text>
    ));
    const { container } = renderChart(() => <Treemap {...props} label={custom} />);
    expect(
      Array.from(
        container.querySelectorAll('[data-testid="custom-label"]'),
        (label) => label.textContent,
      ),
    ).toEqual(["Left", "Right"]);
    expect(custom.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        value: "Left",
        viewBox: expect.objectContaining({ x: 0, y: 0 }),
      }),
    );
  });

  // An element `label` has no Solid equivalent (no cloneElement): a function renders the component.
  it("supports a custom label component", () => {
    function Custom(label: LabelProps) {
      return (
        <text
          x={label.x}
          y={label.y}
          data-testid="element-label"
        >{`Custom: ${String(label.value)}`}</text>
      );
    }
    const { container } = renderChart(() => (
      <Treemap {...props} label={(labelProps) => <Custom {...labelProps} />} />
    ));
    expect(
      Array.from(
        container.querySelectorAll('[data-testid="element-label"]'),
        (label) => label.textContent,
      ),
    ).toEqual(["Custom: Left", "Custom: Right"]);
  });

  it("size-filters default labels but not explicitly configured labels", () => {
    const [label, setLabel] = createSignal<ComponentProps<typeof Treemap>["label"]>(undefined);
    const { container } = renderChart(() => (
      <Treemap {...props} width={10} height={10} label={label()} />
    ));
    expect(readLabels(container)).toHaveLength(0);
    setLabel({ fill: "black" });
    flush();
    expect(readLabels(container)).toHaveLength(2);
  });

  it("does not add default labels to custom tile content", () => {
    const { container } = renderChart(() => (
      <Treemap {...props} content={() => <rect data-testid="custom-tile" />} />
    ));
    expect(readLabels(container)).toHaveLength(0);
    expect(container.querySelectorAll('[data-testid="custom-tile"]')).toHaveLength(3);
  });

  it("resolves label themes by branch rather than by flattened label index", () => {
    const { container } = renderChart(() => (
      <RechartsThemeProvider
        value={{
          graphicalItems: [
            { fill: "red", label: { style: { fill: "purple" } } },
            { fill: "green", label: { style: { fill: "orange" } } },
          ],
        }}
      >
        <Treemap
          {...props}
          data={[
            { name: "Parent A", children: [{ name: "Child A", value: 100 }] },
            { name: "Parent B", children: [{ name: "Child B", value: 100 }] },
          ]}
        />
      </RechartsThemeProvider>
    ));
    expect(
      readLabels(container).map((label) => [label.textContent, label.getAttribute("fill")]),
    ).toEqual([
      ["Parent A", "purple"],
      ["Child A", "purple"],
      ["Parent B", "orange"],
      ["Child B", "orange"],
    ]);
  });

  it("uses the page background as the automatic inside-label color", () => {
    const { container } = renderChart(() => (
      <RechartsThemeProvider
        value={{ graphicalItems: [{ fill: "navy" }], pageBackground: "white" }}
      >
        <Treemap {...props} />
      </RechartsThemeProvider>
    ));
    expect(readLabels(container).map((label) => label.getAttribute("fill"))).toEqual([
      "white",
      "white",
    ]);
  });

  it("lets explicit label fill override the graphical-item label theme", () => {
    const { container } = renderChart(() => (
      <RechartsThemeProvider
        value={{ graphicalItems: [{ fill: "navy", label: { style: { fill: "purple" } } }] }}
      >
        <Treemap {...props} label={{ fill: "orange" }} />
      </RechartsThemeProvider>
    ));
    expect(readLabels(container).map((label) => label.getAttribute("fill"))).toEqual([
      "orange",
      "orange",
    ]);
  });
});

/**
 * True if the element is inside the layer that animates the tile.
 */
function hasAnimatedAncestor(element: Element): boolean {
  return element.closest('[style*="translate"]') != null;
}

// Regression coverage for Treemap-specific label placement.
describe("<Treemap /> label rendering boundaries", () => {
  const props = {
    width: 400,
    height: 250,
    nameKey: "name",
    dataKey: "value",
    isAnimationActive: false,
  };

  it("keeps a parent default label before its full-size child tile", () => {
    const { container } = renderChart(() => (
      <Treemap {...props} data={[{ name: "Parent", children: [{ name: "Child", value: 100 }] }]} />
    ));
    const parent = container.querySelector(".recharts-treemap-depth-1 .recharts-label");
    const childTile = container.querySelector(".recharts-treemap-depth-2 .recharts-rectangle");
    assertNotNull(parent);
    assertNotNull(childTile);
    expect(parent.textContent).toBe("Parent");
    expect(parent.compareDocumentPosition(childTile) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
      0,
    );
  });

  it("keeps default labels in the layer of their tile, like the previous built-in text", () => {
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        data={[{ name: "Leaf", value: 100 }]}
        isAnimationActive
        animationBegin={1000}
      />
    ));
    const label = container.querySelector(".recharts-treemap-depth-1 .recharts-label");
    const tile = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    assertNotNull(label);
    assertNotNull(tile);
    const tileLayer = tile.parentElement?.parentElement;
    assertNotNull(tileLayer);
    expect(tileLayer.contains(label)).toBe(true);
  });

  it("navigates in nest mode when the default name is clicked", () => {
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        type="nest"
        data={[
          { name: "Group", children: [{ name: "Child", value: 100 }] },
          { name: "Other", value: 100 },
        ]}
      />
    ));
    fireEvent.click(screen.getByText("Group"));
    flush();
    expect(
      Array.from(container.querySelectorAll(".recharts-label"), (label) => label.textContent),
    ).toEqual(["Child"]);
  });

  it("does not animate explicitly configured labels while tiles animate", () => {
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        data={[{ name: "Leaf", value: 100 }]}
        isAnimationActive
        animationBegin={1000}
        label={false}
      >
        <LabelList dataKey="name" />
      </Treemap>
    ));
    const label = container.querySelector(".recharts-label-list .recharts-label");
    assertNotNull(label);
    expect(label.textContent).toBe("Leaf");
    expect(hasAnimatedAncestor(label)).toBe(false);
    const tile = container.querySelector(".recharts-treemap-depth-1 .recharts-rectangle");
    assertNotNull(tile);
    expect(hasAnimatedAncestor(tile)).toBe(true);
  });
});

describe("<Treemap /> static label background regressions", () => {
  const props = {
    width: 400,
    height: 250,
    data: [{ name: "Leaf", value: 100 }],
    isAnimationActive: true,
    animationBegin: 1000,
    animationDuration: 3000,
  };
  const labelSettings = {
    position: "inside" as const,
    angle: 30,
    background: { fill: "white", stroke: "black", style: { opacity: 0.75 } },
  };
  let getBBoxDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    getBBoxDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    Object.defineProperty(SVGElement.prototype, "getBBox", {
      configurable: true,
      value: () => ({ x: 180, y: 115, width: 40, height: 20 }),
    });
  });

  afterEach(() => {
    if (getBBoxDescriptor == null) {
      Reflect.deleteProperty(SVGElement.prototype, "getBBox");
    } else {
      Object.defineProperty(SVGElement.prototype, "getBBox", getBBoxDescriptor);
    }
  });

  it.each(["implicit", "explicit"])(
    "keeps a portaled %s label background and text static",
    (kind) => {
      const { container } = renderChart(() => (
        <Treemap {...props} label={kind === "implicit" ? labelSettings : false}>
          {kind === "explicit" ? <LabelList {...labelSettings} /> : null}
        </Treemap>
      ));
      const background = container.querySelector<SVGRectElement>(".recharts-text-background");
      const text = container.querySelector<SVGTextElement>(".recharts-label");
      assertNotNull(background);
      assertNotNull(text);
      expect(hasAnimatedAncestor(text)).toBe(false);
      expect(hasAnimatedAncestor(background)).toBe(false);
      expect(background.style.translate).toBe("");
      expect(background.style.transition).toBe("");
      expect(background.style.opacity).toBe("0.75");
      expect(background.getAttribute("fill")).toBe("white");
      expect(background.getAttribute("stroke")).toBe("black");
      expect(text.getAttribute("transform")).toContain("rotate(30");
      expect(background.getAttribute("transform")).toBe(text.getAttribute("transform"));
    },
  );

  it("keeps an inline background static", () => {
    const { container } = renderChart(() => (
      <Treemap {...props} label={false}>
        <LabelList {...labelSettings} zIndex={0} />
      </Treemap>
    ));
    const background = container.querySelector<SVGRectElement>(".recharts-text-background");
    assertNotNull(background);
    expect(hasAnimatedAncestor(background)).toBe(false);
    expect(background.style.translate).toBe("");
  });

  it("retains an explicit background zIndex without animation", () => {
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        label={{ position: "inside", background: { zIndex: 500, fill: "white" } }}
      />
    ));
    const background = container.querySelector<SVGRectElement>(
      ".recharts-zIndex-layer_500 .recharts-text-background",
    );
    assertNotNull(background);
    expect(hasAnimatedAncestor(background)).toBe(false);
    expect(background.style.translate).toBe("");
  });

  it("keeps backgrounds enabled by a graphical-item theme static", () => {
    const { container } = renderChart(() => (
      <RechartsThemeProvider
        value={{ graphicalItems: [{ fill: "navy", label: { background: true } }] }}
      >
        <Treemap {...props} label={{ position: "inside" }} />
      </RechartsThemeProvider>
    ));
    const background = container.querySelector<SVGRectElement>(".recharts-text-background");
    assertNotNull(background);
    expect(hasAnimatedAncestor(background)).toBe(false);
    expect(background.style.translate).toBe("");
  });

  it("keeps default-label backgrounds static with an explicit themed zIndex", () => {
    const { container } = renderChart(() => (
      <RechartsThemeProvider
        value={{ graphicalItems: [{ fill: "navy", label: { background: { zIndex: 500 } } }] }}
      >
        <Treemap {...props} />
      </RechartsThemeProvider>
    ));
    const background = container.querySelector<SVGRectElement>(
      ".recharts-zIndex-layer_500 .recharts-text-background",
    );
    assertNotNull(background);
    expect(background.style.translate).toBe("");
  });

  it("keeps labels static when tile animation is disabled", () => {
    const [isAnimationActive, setIsAnimationActive] = createSignal(true);
    const { container } = renderChart(() => (
      <Treemap {...props} label={labelSettings} isAnimationActive={isAnimationActive()} />
    ));
    setIsAnimationActive(false);
    flush();
    const background = container.querySelector<SVGRectElement>(".recharts-text-background");
    assertNotNull(background);
    expect(hasAnimatedAncestor(background)).toBe(false);
    expect(background.style.transition).toBe("");
  });
});

describe("<Treemap /> typography theme without graphical-item styles", () => {
  it.each([
    { typography: { fill: "purple" }, expected: "purple" },
    { typography: { color: "green" }, expected: "green" },
    { typography: { fill: "purple", color: "green" }, expected: "purple" },
  ])(
    "uses $expected for default labels with an empty graphicalItems palette",
    ({ typography, expected }) => {
      const { container } = renderChart(() => (
        <RechartsThemeProvider value={{ graphicalItems: [], typography }}>
          <Treemap width={400} height={250} data={siblingGapData} isAnimationActive={false} />
        </RechartsThemeProvider>
      ));
      const labels = container.querySelectorAll(".recharts-label");
      expect(labels).toHaveLength(2);
      expect(Array.from(labels, (label) => label.getAttribute("fill"))).toEqual([
        expected,
        expected,
      ]);
    },
  );
});

describe("<Treemap /> labels without extra contexts", () => {
  const props = {
    width: 400,
    height: 250,
    data: siblingGapData,
    isAnimationActive: false,
    nameKey: "name",
    dataKey: "value",
  } as const;

  function readLabelTexts(container: Element): ReadonlyArray<string | null> {
    return Array.from(container.querySelectorAll(".recharts-label"), (label) => label.textContent);
  }

  it("draws the default names without taking pointer events, so the tile keeps hover, click and touch", () => {
    const { container } = renderChart(() => <Treemap {...props} />);
    const labels = Array.from(container.querySelectorAll(".recharts-label"));

    expect(labels.map((label) => label.textContent)).toEqual(["Left", "Right"]);
    labels.forEach((label) => expect(label).toHaveAttribute("pointer-events", "none"));
  });

  it("draws labels from the label prop without taking pointer events, unless set explicitly", () => {
    const [pointerEvents, setPointerEvents] = createSignal<"auto" | undefined>(undefined);
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        label={
          pointerEvents() == null
            ? { dataKey: "value" }
            : { dataKey: "value", pointerEvents: pointerEvents() }
        }
      />
    ));
    container
      .querySelectorAll(".recharts-label")
      .forEach((label) => expect(label).toHaveAttribute("pointer-events", "none"));

    setPointerEvents("auto");
    flush();
    container
      .querySelectorAll(".recharts-label")
      .forEach((label) => expect(label).toHaveAttribute("pointer-events", "auto"));
  });

  it("renders LabelList children in addition to the default names", () => {
    const { container } = renderChart(() => (
      <Treemap {...props}>
        <LabelList dataKey="value" />
      </Treemap>
    ));

    const texts = readLabelTexts(container);
    expect(texts).toHaveLength(4);
    expect(texts).toEqual(expect.arrayContaining(["Left", "Right", "100", "100"]));
  });

  it("renders only the LabelList children with label={false}", () => {
    const { container } = renderChart(() => (
      <Treemap {...props} label={false}>
        <LabelList dataKey="value" />
      </Treemap>
    ));

    expect(readLabelTexts(container)).toEqual(["100", "100"]);
  });

  it("renders no labels with label={false} and no children", () => {
    const { container } = renderChart(() => <Treemap {...props} label={false} />);

    expect(container.querySelectorAll(".recharts-label")).toHaveLength(0);
  });

  it("keeps the nest indicator arrow next to the default name", () => {
    const { container } = renderChart(() => (
      <Treemap
        {...props}
        type="nest"
        data={[
          {
            name: "Group",
            children: [
              { name: "One", value: 1 },
              { name: "Two", value: 1 },
            ],
          },
        ]}
      />
    ));

    expect(container.querySelector(".recharts-polygon")).toBeInTheDocument();
    expect(readLabelTexts(container)).toEqual(["Group"]);
  });
});

// recharts stores the nameKey value as it is (Treemap.tsx:192) and its breadcrumb falls back to
// "root" for a name that is not a string (Treemap.tsx:1549-1550).
describe("Treemap with numeric names", () => {
  const numericNames = [
    {
      name: 2023,
      children: [
        { name: 1, size: 100 },
        { name: 2, size: 60 },
      ],
    },
    { name: 2024, size: 120 },
  ];

  it("passes a numeric name to content as a number", () => {
    const names: unknown[] = [];
    render(() => (
      <Treemap
        width={500}
        height={300}
        data={numericNames}
        dataKey="size"
        isAnimationActive={false}
        content={(node: TreemapNode) => {
          names.push(node.name);
          return <rect />;
        }}
      />
    ));
    flush();
    // recharts: ["", 2023, 1, 2, 2024]
    expect(names).toContain(2023);
    expect(names).not.toContain("2023");
  });

  it("labels a drilled-in node with a numeric name 'root' in the breadcrumb", () => {
    const { container } = render(() => (
      <Treemap
        width={500}
        height={330}
        data={numericNames}
        dataKey="size"
        type="nest"
        isAnimationActive={false}
      />
    ));
    flush();
    const tile = container.querySelector('path[name="2023"]');
    expect(tile).not.toBeNull();
    tile?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    flush();
    const crumbs = [...container.querySelectorAll(".recharts-treemap-nest-index-box")].map(
      (e) => e.textContent,
    );
    expect(crumbs).toEqual(["", "root"]);
  });
});

// recharts passes a node's className through (Treemap.tsx:939, omit(nodeProps, ['children', 'id'])).
describe("Treemap with a className in a data entry", () => {
  it("puts it on the tile", () => {
    const { container } = render(() => (
      <Treemap
        width={300}
        height={200}
        data={[
          { name: "A", size: 3, className: "ta" },
          { name: "B", size: 5 },
        ]}
        dataKey="size"
        isAnimationActive={false}
      />
    ));
    flush();
    expect(container.querySelector('path[name="A"]')?.getAttribute("class")).toBe(
      "recharts-rectangle ta",
    );
    expect(container.querySelector('path[name="B"]')?.getAttribute("class")).toBe(
      "recharts-rectangle",
    );
  });
});
