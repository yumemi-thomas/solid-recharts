// Not a recharts spec: pins the DOM behaviour that recharts gets from React.
// - recharts keeps a hovered item's element (ActiveShapeUtils.tsx:104-131 renders the same element type for
//   the default shape and an object `activeShape`, Pie.tsx:1000-1050), so a touch that started on it still
//   bubbles to the chart.
// - React derives onMouseEnter / onMouseLeave from mouseover / mouseout (RechartsWrapper.tsx:298-306, 442;
//   Pie.tsx:1044-1045; Funnel.tsx:489, 517; Scatter.tsx:805-806). Chromium sends no native mouseleave to the
//   ancestors of an element inserted under the pointer, but it does send mouseout; e2e/mouseBoundary.e2e.ts
//   checks that in a real browser.
import { describe, expect, it, vi } from "vitest";
import { flush } from "solid-js";
import { fireEvent, render } from "@solidjs/testing-library";
import {
  Bar,
  BarChart,
  DefaultZIndexes,
  Funnel,
  FunnelChart,
  Pie,
  PieChart,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "../../src";

const data = [
  { name: "A", uv: 400 },
  { name: "B", uv: 300 },
  { name: "C", uv: 300 },
];

function nthElement(container: Element, selector: string, index: number): Element {
  const element = container.querySelectorAll(selector)[index];
  if (element == null) {
    throw new Error(`no element ${selector} at ${index}`);
  }
  return element;
}

describe("hovered item keeps its DOM node", () => {
  it("Pie sector path survives hover", () => {
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Tooltip />
        <Pie data={data} dataKey="uv" isAnimationActive={false} />
      </PieChart>
    ));
    const sector = nthElement(container, ".recharts-pie-sector", 1);
    const pathBefore = sector.querySelector("path");
    fireEvent.mouseEnter(sector);
    flush();
    expect(container.querySelector(".recharts-tooltip-wrapper")?.textContent).toContain("300");
    expect(pathBefore?.isConnected).toBe(true);
  });

  it("Pie sector with an activeShape object survives hover and gets its props", () => {
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie data={data} dataKey="uv" isAnimationActive={false} activeShape={{ fill: "red" }} />
      </PieChart>
    ));
    const sector = nthElement(container, ".recharts-pie-sector", 1);
    const pathBefore = sector.querySelector("path");
    fireEvent.mouseEnter(sector);
    flush();
    expect(pathBefore?.isConnected).toBe(true);
    expect(pathBefore?.getAttribute("fill")).toBe("red");
    fireEvent.mouseLeave(sector);
    flush();
    expect(pathBefore?.isConnected).toBe(true);
    expect(pathBefore?.getAttribute("fill")).not.toBe("red");
  });

  it("Funnel trapezoid with activeShape survives hover", () => {
    const { container } = render(() => (
      <FunnelChart width={400} height={400}>
        <Tooltip />
        <Funnel data={data} dataKey="uv" isAnimationActive={false} activeShape={{ fill: "red" }} />
      </FunnelChart>
    ));
    const trapezoid = nthElement(container, ".recharts-funnel-trapezoid", 1);
    const pathBefore = trapezoid.querySelector("path");
    fireEvent.mouseEnter(trapezoid);
    flush();
    expect(pathBefore?.isConnected).toBe(true);
    expect(pathBefore?.getAttribute("fill")).toBe("red");
  });

  it("a function shape still renders again with the new props", () => {
    const calls: Array<boolean> = [];
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie
          data={data}
          dataKey="uv"
          isAnimationActive={false}
          shape={(props: { isActive: boolean }) => {
            calls.push(props.isActive);
            return <path class="custom" />;
          }}
        />
      </PieChart>
    ));
    expect(calls).toEqual([false, false, false]);
    fireEvent.mouseEnter(nthElement(container, ".recharts-pie-sector", 1));
    flush();
    expect(calls).toEqual([false, false, false, true]);
  });
});

describe("enter and leave derived from mouseover and mouseout", () => {
  // What Chromium sends when the pointer leaves an element that was inserted under it: `mouseout`
  // with an outside relatedTarget, but no native `mouseleave`.
  it("Pie item and chart onMouseLeave run on a mouseout to outside the chart", () => {
    const onItemLeave = vi.fn();
    const onChartLeave = vi.fn();
    const { container } = render(() => (
      <PieChart width={400} height={400} onMouseLeave={onChartLeave}>
        <Tooltip />
        <Pie data={data} dataKey="uv" isAnimationActive={false} onMouseLeave={onItemLeave} />
      </PieChart>
    ));
    const sector = nthElement(container, ".recharts-pie-sector", 1);
    fireEvent.mouseEnter(sector);
    flush();
    const path = nthElement(container, ".recharts-pie-sector path", 1);
    fireEvent.mouseOut(path, { relatedTarget: document.body });
    flush();
    expect(onItemLeave).toHaveBeenCalledTimes(1);
    expect(onChartLeave).toHaveBeenCalledTimes(1);
  });

  it("a mouseout to another element of the same item is no leave", () => {
    const onItemLeave = vi.fn();
    const onChartLeave = vi.fn();
    const { container } = render(() => (
      <PieChart width={400} height={400} onMouseLeave={onChartLeave}>
        <Pie data={data} dataKey="uv" isAnimationActive={false} onMouseLeave={onItemLeave} />
      </PieChart>
    ));
    const sector = nthElement(container, ".recharts-pie-sector", 1);
    fireEvent.mouseOver(sector);
    fireEvent.mouseOut(nthElement(container, ".recharts-pie-sector path", 1), {
      relatedTarget: sector,
    });
    expect(onItemLeave).not.toHaveBeenCalled();
    expect(onChartLeave).not.toHaveBeenCalled();
  });

  it("calls the item handlers once when the browser sends both events of a move", () => {
    const onItemEnter = vi.fn();
    const onItemLeave = vi.fn();
    const onItemOut = vi.fn();
    const { container } = render(() => (
      <PieChart width={400} height={400}>
        <Pie
          data={data}
          dataKey="uv"
          isAnimationActive={false}
          onMouseEnter={onItemEnter}
          onMouseLeave={onItemLeave}
          onMouseOut={onItemOut}
        />
      </PieChart>
    ));
    const sector = nthElement(container, ".recharts-pie-sector", 1);
    const path = nthElement(container, ".recharts-pie-sector path", 1);
    fireEvent.mouseOver(path, { relatedTarget: document.body });
    fireEvent.mouseEnter(sector, { relatedTarget: document.body });
    flush();
    expect(onItemEnter).toHaveBeenCalledTimes(1);
    expect(onItemEnter.mock.calls[0]?.slice(0, 2)).toEqual([
      expect.objectContaining({ name: "B" }),
      1,
    ]);
    fireEvent.mouseOut(path, { relatedTarget: document.body });
    fireEvent.mouseLeave(sector, { relatedTarget: document.body });
    flush();
    expect(onItemOut).toHaveBeenCalledTimes(1);
    expect(onItemLeave).toHaveBeenCalledTimes(1);
  });

  it("Scatter with activeShape reports one enter and one leave while its point moves to the active layer", () => {
    const onItemEnter = vi.fn();
    const onItemLeave = vi.fn();
    const { container } = render(() => (
      <ScatterChart width={400} height={400}>
        <XAxis dataKey="uv" />
        <YAxis dataKey="uv" />
        <Tooltip />
        <Scatter
          data={data}
          isAnimationActive={false}
          activeShape={{ fill: "red" }}
          onMouseEnter={onItemEnter}
          onMouseLeave={onItemLeave}
        />
      </ScatterChart>
    ));
    fireEvent.mouseOver(nthElement(container, ".recharts-scatter-symbol path", 1), {
      relatedTarget: document.body,
    });
    flush();
    // the active point was rendered again above the others: the pointer is now over that element
    const activePath = nthElement(container, ".recharts-active-shape path", 0);
    fireEvent.mouseOver(activePath, { relatedTarget: null });
    flush();
    expect(onItemEnter).toHaveBeenCalledTimes(1);
    fireEvent.mouseOut(activePath, { relatedTarget: document.body });
    flush();
    expect(onItemLeave).toHaveBeenCalledTimes(1);
  });

  // React bubbles events from a portal to its parent components: the active bar, moved to its zIndex layer,
  // is still inside its item.
  it("a Bar item is not left when the pointer moves to its bar in the active layer", () => {
    const onItemEnter = vi.fn();
    const onItemLeave = vi.fn();
    const { container } = render(() => (
      <BarChart width={400} height={400} data={data}>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip shared={false} />
        <Bar
          dataKey="uv"
          isAnimationActive={false}
          activeBar={{ fill: "red" }}
          onMouseEnter={onItemEnter}
          onMouseLeave={onItemLeave}
        />
      </BarChart>
    ));
    const item = nthElement(container, ".recharts-bar-rectangle", 1);
    fireEvent.mouseOver(nthElement(item, "path", 0), { relatedTarget: document.body });
    flush();
    expect(onItemEnter).toHaveBeenCalledTimes(1);
    const activeBar = nthElement(
      container,
      `.recharts-zIndex-layer_${DefaultZIndexes.activeBar} .recharts-rectangle`,
      0,
    );
    expect(item.contains(activeBar)).toBe(false);
    fireEvent.mouseLeave(item, { relatedTarget: activeBar });
    fireEvent.mouseOver(activeBar, { relatedTarget: item });
    flush();
    expect(onItemLeave).not.toHaveBeenCalled();
    expect(onItemEnter).toHaveBeenCalledTimes(1);
    fireEvent.mouseOut(activeBar, { relatedTarget: document.body });
    flush();
    expect(onItemLeave).toHaveBeenCalledTimes(1);
  });

  // Touch events keep targeting the element the touch started on, also after it left the document.
  it("Pie chart onTouchEnd still runs after the touched sector became active", () => {
    const onTouchEnd = vi.fn();
    const { container } = render(() => (
      <PieChart width={400} height={400} onTouchEnd={onTouchEnd}>
        <Tooltip />
        <Pie data={data} dataKey="uv" isAnimationActive={false} />
      </PieChart>
    ));
    const sector = nthElement(container, ".recharts-pie-sector", 1);
    const touched = nthElement(sector, "path", 0);
    fireEvent.touchStart(touched);
    fireEvent.mouseEnter(sector);
    flush();
    fireEvent.touchEnd(touched);
    expect(onTouchEnd).toHaveBeenCalledTimes(1);
  });
});

// React dispatches the onMouseEnter events it derives from one `mouseover` from the outermost element to
// the innermost (EnterLeaveEventPlugin), so recharts calls the chart's onMouseEnter
// (vendor/recharts-reference/src/chart/RechartsWrapper.tsx:290-296, 441) before the item's (Pie.tsx:1044,
// and the Bar item handlers). Order captured from recharts 3.11.3 in Chromium:
// ["pie1:chart.enter","pie1:item.enter.A"], ["bar1:chart.enter","bar1:item.enter.b"].
describe("enter order", () => {
  it("Pie: chart onMouseEnter runs before the item onMouseEnter on one mouseover from outside", () => {
    const order: string[] = [];
    const { container } = render(() => (
      <PieChart width={400} height={400} onMouseEnter={() => order.push("chart")}>
        <Pie
          data={data}
          dataKey="uv"
          isAnimationActive={false}
          onMouseEnter={() => order.push("item")}
        />
      </PieChart>
    ));
    const path = nthElement(container, ".recharts-pie-sector path", 1);
    fireEvent.mouseOver(path, { relatedTarget: document.body });
    flush();
    expect(order).toEqual(["chart", "item"]);
  });

  it("Bar: chart onMouseEnter runs before the item onMouseEnter on one mouseover from outside", () => {
    const order: string[] = [];
    const { container } = render(() => (
      <BarChart width={400} height={400} data={data} onMouseEnter={() => order.push("chart")}>
        <XAxis dataKey="name" />
        <YAxis />
        <Bar dataKey="uv" isAnimationActive={false} onMouseEnter={() => order.push("item")} />
      </BarChart>
    ));
    const rect = nthElement(container, ".recharts-bar-rectangle path", 1);
    fireEvent.mouseOver(rect, { relatedTarget: document.body });
    flush();
    expect(order).toEqual(["chart", "item"]);
  });
});

// recharts gets these handlers from React, whose synthetic onMouseEnter / onMouseLeave events have the type
// "mouseenter" / "mouseleave"; the chart's external events are throttled by that type
// (vendor/recharts-reference/src/state/externalEventsMiddleware.ts, `reactEvent.type`).
describe("derived enter and leave events report React's event type", () => {
  it("Pie item and chart handlers see mouseenter / mouseleave", () => {
    const types: string[] = [];
    const { container } = render(() => (
      <PieChart
        width={400}
        height={400}
        onMouseEnter={(_state, event) => types.push(`chart:${event.type}`)}
        onMouseLeave={(_state, event) => types.push(`chart:${event.type}`)}
      >
        <Pie
          data={data}
          dataKey="uv"
          isAnimationActive={false}
          onMouseEnter={(_entry, _index, event) => types.push(`item:${event.type}`)}
          onMouseLeave={(_entry, _index, event) => types.push(`item:${event.type}`)}
        />
      </PieChart>
    ));
    const path = nthElement(container, ".recharts-pie-sector path", 1);
    fireEvent.mouseOver(path, { relatedTarget: document.body });
    flush();
    fireEvent.mouseOut(nthElement(container, ".recharts-pie-sector path", 1), {
      relatedTarget: document.body,
    });
    flush();
    expect(types).toEqual([
      "chart:mouseenter",
      "item:mouseenter",
      "item:mouseleave",
      "chart:mouseleave",
    ]);
  });
});
