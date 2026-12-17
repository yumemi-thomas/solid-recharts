import { Show, createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@solidjs/testing-library";
import { assertNotNull } from "../helper/assertNotNull";
import { getMockDomRect, mockGetBoundingClientRect } from "../helper/mockGetBoundingClientRect";
import { mockHTMLElementProperty } from "../helper/mockHTMLElementProperty";
import { Bar, BarChart } from "../../src";
import { RechartsWrapper } from "../../src/chart/RechartsWrapper";

/*
 * Ported from recharts 3.11.3 test/chart/RechartsWrapper.spec.tsx.
 * Solid adaptation: React rerender is represented by a signal-driven remount.
 */

describe("RechartsWrapper", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should call onMouseEnter, and onMouseLeave handlers", () => {
    const onMouseEnterSpy = vi.fn();
    const onMouseLeaveSpy = vi.fn();
    const { container } = render(() => (
      <BarChart
        width={800}
        height={400}
        onMouseEnter={onMouseEnterSpy}
        onMouseLeave={onMouseLeaveSpy}
      />
    ));

    const wrapper = container.querySelector(".recharts-wrapper");
    assertNotNull(wrapper);
    expect(wrapper).toBeInTheDocument();

    expect(onMouseEnterSpy).not.toHaveBeenCalled();
    expect(onMouseLeaveSpy).not.toHaveBeenCalled();

    fireEvent.mouseEnter(wrapper);
    flush();

    expect(onMouseEnterSpy).toHaveBeenCalledTimes(1);
    expect(onMouseLeaveSpy).not.toHaveBeenCalled();

    fireEvent.mouseLeave(wrapper);
    flush();

    expect(onMouseEnterSpy).toHaveBeenCalledTimes(1);
    expect(onMouseLeaveSpy).toHaveBeenCalledTimes(1);
  });

  it("should call onMouseLeave once for the mouseout and mouseleave of one exit", () => {
    const onMouseLeave = vi.fn();
    const { container } = render(() => (
      <BarChart width={800} height={400} onMouseLeave={onMouseLeave} />
    ));
    const wrapper = container.querySelector(".recharts-wrapper");
    assertNotNull(wrapper);

    fireEvent.mouseOut(wrapper);
    fireEvent.mouseLeave(wrapper);
    flush();

    expect(onMouseLeave).toHaveBeenCalledTimes(1);
  });

  it("should disconnect the previous ResizeObserver before creating a new one when the DOM node changes", () => {
    const observeSpy = vi.fn();
    const disconnectSpy = vi.fn();

    const ResizeObserverMock = vi.fn(function ResizeObserverMock() {
      return {
        observe: observeSpy,
        unobserve: vi.fn(),
        disconnect: disconnectSpy,
      };
    });
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);

    const [version, setVersion] = createSignal(0);
    render(() => (
      <Show keyed when={version() + 1}>
        <RechartsWrapper responsive width={100} height={100} ref={() => undefined}>
          <div />
        </RechartsWrapper>
      </Show>
    ));

    expect(ResizeObserverMock).toHaveBeenCalledTimes(1);
    expect(observeSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).not.toHaveBeenCalled();

    setVersion(1);
    flush();

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(ResizeObserverMock).toHaveBeenCalledTimes(2);
    expect(observeSpy).toHaveBeenCalledTimes(2);
  });

  it("should not log errors or warnings about state when it unmounts", () => {
    // Upstream: "should not throw when ref callback receives null (React 19 Suspense
    // disappearLayoutEffects)". Solid never calls a ref with null, the unmount part applies.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const { unmount } = render(() => (
        <RechartsWrapper responsive width={100} height={100}>
          <div />
        </RechartsWrapper>
      ));

      unmount();

      const errors = errorSpy.mock.calls
        .map((call) => call[0])
        .filter((msg) => typeof msg === "string" && msg.includes("state"));
      const warns = warnSpy.mock.calls
        .map((call) => call[0])
        .filter((msg) => typeof msg === "string" && msg.includes("state"));

      expect(errors).toHaveLength(0);
      expect(warns).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  describe("first size measurement", () => {
    const data = [{ uv: 4 }, { uv: 3 }, { uv: 5 }];

    function getSurfaceSize(container: Element) {
      const surface = container.querySelector("svg.recharts-surface");
      assertNotNull(surface);
      return { width: surface.getAttribute("width"), height: surface.getAttribute("height") };
    }

    beforeEach(() => {
      // The border box: a 400x200 content box with 20px of padding on every side
      mockGetBoundingClientRect({ width: 440, height: 240 });
    });

    it("excludes padding in a chart with a percentage size", () => {
      const { container } = render(() => (
        <BarChart width="100%" height="100%" data={data} style={{ padding: "20px" }}>
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ));
      expect(getSurfaceSize(container)).toEqual({ width: "400", height: "200" });
    });

    it("excludes padding in a responsive chart", () => {
      vi.stubGlobal(
        "ResizeObserver",
        vi.fn(function ResizeObserverMock() {
          return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
        }),
      );
      const { container } = render(() => (
        <BarChart
          responsive
          data={data}
          style={{ width: "400px", height: "200px", padding: "20px" }}
        >
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ));
      expect(getSurfaceSize(container)).toEqual({ width: "400", height: "200" });
    });

    it("excludes border as well as padding", () => {
      // The client size excludes the 5px border on each side
      mockHTMLElementProperty("clientWidth", 430);
      mockHTMLElementProperty("clientHeight", 230);
      const { container } = render(() => (
        <BarChart
          width="100%"
          height="100%"
          data={data}
          style={{ padding: "15px", border: "5px solid black" }}
        >
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ));
      expect(getSurfaceSize(container)).toEqual({ width: "400", height: "200" });
    });

    it("ignores a CSS transform that scales the painted box", () => {
      // Inside a parent with `transform: scale(0.5)`, the painted box is half the layout box
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
        getMockDomRect({ width: 220, height: 120 }),
      );
      mockHTMLElementProperty("clientWidth", 440);
      mockHTMLElementProperty("clientHeight", 240);
      const { container } = render(() => (
        <BarChart width="100%" height="100%" data={data} style={{ padding: "20px" }}>
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ));
      expect(getSurfaceSize(container)).toEqual({ width: "400", height: "200" });
    });

    it("measures the whole box when there is no padding or border", () => {
      const { container } = render(() => (
        <BarChart width="100%" height="100%" data={data}>
          <Bar dataKey="uv" isAnimationActive={false} />
        </BarChart>
      ));
      expect(getSurfaceSize(container)).toEqual({ width: "440", height: "240" });
    });
  });

  // Not an upstream spec case: recharts spreads `width` / `height` onto the wrapper div
  // (src/chart/RechartsWrapper.tsx:418-420, then `<div {...props} />` at :118, :171, :191), and React renders
  // them as attributes. Captured from recharts 3.11.3 in Chromium: `<div width="400" height="300" class="recharts-wrapper">`.
  describe("width and height attributes of the wrapper div", () => {
    const wrapperOf = (container: HTMLElement): Element => {
      const wrapper = container.querySelector(".recharts-wrapper");
      assertNotNull(wrapper);
      return wrapper;
    };

    it("renders the numeric width and height props", () => {
      const { container } = render(() => <BarChart width={400} height={300} />);
      expect(wrapperOf(container).getAttribute("width")).toBe("400");
      expect(wrapperOf(container).getAttribute("height")).toBe("300");
    });

    it("renders a percentage as it is given", () => {
      const { container } = render(() => <BarChart width="100%" height="50%" />);
      expect(wrapperOf(container).getAttribute("width")).toBe("100%");
      expect(wrapperOf(container).getAttribute("height")).toBe("50%");
    });

    it("falls back to the style's width and height", () => {
      const { container } = render(() => <BarChart style={{ width: "120px", height: "80%" }} />);
      expect(wrapperOf(container).getAttribute("width")).toBe("120px");
      expect(wrapperOf(container).getAttribute("height")).toBe("80%");
    });

    it("renders no attribute without a size", () => {
      const { container } = render(() => <BarChart />);
      expect(wrapperOf(container).hasAttribute("width")).toBe(false);
      expect(wrapperOf(container).hasAttribute("height")).toBe(false);
    });
  });
});
