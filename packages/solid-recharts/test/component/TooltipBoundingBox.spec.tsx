// Ported from recharts 3.11.3 test/component/TooltipBoundingBox.spec.tsx.
// Harness adaptations: React render -> Solid render(() => <…/>) + flush();
// @testing-library/react -> @solidjs/testing-library;
// userEvent.keyboard('{Escape}') -> fireEvent.keyDown(document, { key: 'Escape' }).
import { createSignal, flush } from "solid-js";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@solidjs/testing-library";
import { TooltipBoundingBox } from "../../src/component/TooltipBoundingBox";
import type { TooltipBoundingBoxProps } from "../../src/component/TooltipBoundingBox";

describe("TooltipBoundingBox", () => {
  const defaultProps: TooltipBoundingBoxProps = {
    innerRef(): void {},
    lastBoundingBox: {
      width: 0,
      height: 0,
    },
    active: true,
    hasPayload: true,
    children: "Hello world!",
    coordinate: { x: 1, y: 2 },
    allowEscapeViewBox: {
      x: false,
      y: false,
    },
    animationDuration: 0,
    animationEasing: "ease",
    isAnimationActive: false,
    offset: 0,
    position: {},
    reverseDirection: {
      x: false,
      y: false,
    },
    useTranslate3d: false,
    viewBox: {},
    wrapperStyle: {},
    hasPortalFromProps: false,
  };

  it("should render children when active prop is true", () => {
    render(() => <TooltipBoundingBox {...defaultProps} />);
    expect(screen.getByText("Hello world!")).toBeInTheDocument();
    expect(screen.getByText("Hello world!")).toBeVisible();
  });

  it("should hide children when active prop is false", () => {
    render(() => <TooltipBoundingBox {...defaultProps} active={false} />);
    expect(screen.getByText("Hello world!")).toBeInTheDocument();
    expect(screen.getByText("Hello world!")).not.toBeVisible();
  });

  it("should hide children when there is no payload", () => {
    render(() => <TooltipBoundingBox {...defaultProps} hasPayload={false} />);
    expect(screen.getByText("Hello world!")).toBeInTheDocument();
    expect(screen.getByText("Hello world!")).not.toBeVisible();
  });

  it("should hide children when dismissed using Escape key", () => {
    render(() => <TooltipBoundingBox {...defaultProps} />);
    const element = screen.getByText("Hello world!");

    expect(element).toBeVisible();

    fireEvent.keyDown(document, { key: "Escape" });
    flush();
    expect(element).toBeInTheDocument();
    expect(element).not.toBeVisible();
  });

  describe("offset prop", () => {
    it("should accept number offset", () => {
      render(() => <TooltipBoundingBox {...defaultProps} offset={15} />);
      expect(screen.getByText("Hello world!")).toBeInTheDocument();
    });

    it("should accept Coordinate offset with different x and y values", () => {
      render(() => <TooltipBoundingBox {...defaultProps} offset={{ x: 10, y: 20 }} />);
      expect(screen.getByText("Hello world!")).toBeInTheDocument();
    });

    it("should accept Coordinate offset with negative values", () => {
      render(() => <TooltipBoundingBox {...defaultProps} offset={{ x: -5, y: 15 }} />);
      expect(screen.getByText("Hello world!")).toBeInTheDocument();
    });
  });

  describe("position", () => {
    const viewBox = { x: 0, y: 0, width: 100, height: 100 };
    const boxWithSize = { width: 10, height: 10, left: 0, top: 0 };
    const emptyBox = { width: 0, height: 0, left: 0, top: 0 };

    function getWrapper(): HTMLElement {
      const wrapper = screen.getByText("Hello world!");
      expect(wrapper).toHaveClass("recharts-tooltip-wrapper");
      return wrapper;
    }

    function renderWithRerender(initial: Partial<TooltipBoundingBoxProps>) {
      const [props, setProps] = createSignal(initial);
      render(() => (
        <TooltipBoundingBox
          {...defaultProps}
          viewBox={viewBox}
          lastBoundingBox={props().lastBoundingBox ?? null}
          coordinate={props().coordinate ?? defaultProps.coordinate}
          active={props().active ?? true}
        />
      ));
      return {
        rerender: (next: Partial<TooltipBoundingBoxProps>): void => {
          setProps(next);
          flush();
        },
      };
    }

    it("should not set transform before the box has a size", () => {
      renderWithRerender({ lastBoundingBox: emptyBox });
      expect(getWrapper().style.transform).toBe("");
    });

    it("should set transform once the box has a size", () => {
      renderWithRerender({ lastBoundingBox: boxWithSize });
      expect(getWrapper().style.transform).toBe("translate(1px, 2px)");
    });

    it("should keep positioning with the last size when the box becomes empty", () => {
      const { rerender } = renderWithRerender({ lastBoundingBox: boxWithSize });
      rerender({ lastBoundingBox: emptyBox, active: false });
      expect(getWrapper().style.transform).toBe("translate(1px, 2px)");

      rerender({ lastBoundingBox: emptyBox, coordinate: { x: 95, y: 60 } });
      // 95 + 10 overflows the viewBox width, so the last size moves the tooltip to the left of the coordinate
      expect(getWrapper().style.transform).toBe("translate(85px, 60px)");
    });

    it("should keep positioning with the latest size when the content changes size between empty intervals", () => {
      const largerBox = { width: 30, height: 10, left: 0, top: 0 };
      const { rerender } = renderWithRerender({
        lastBoundingBox: boxWithSize,
        coordinate: { x: 85, y: 2 },
      });
      // 85 + 10 fits in the viewBox width
      expect(getWrapper().style.transform).toBe("translate(85px, 2px)");

      rerender({ lastBoundingBox: emptyBox, coordinate: { x: 85, y: 2 }, active: false });
      expect(getWrapper().style.transform).toBe("translate(85px, 2px)");

      rerender({ lastBoundingBox: largerBox, coordinate: { x: 85, y: 2 } });
      // 85 + 30 overflows the viewBox width, so the tooltip moves to the left of the coordinate
      expect(getWrapper().style.transform).toBe("translate(55px, 2px)");

      rerender({ lastBoundingBox: emptyBox, coordinate: { x: 85, y: 2 }, active: false });
      expect(getWrapper().style.transform).toBe("translate(55px, 2px)");

      rerender({ lastBoundingBox: emptyBox, coordinate: { x: 85, y: 60 } });
      expect(getWrapper().style.transform).toBe("translate(55px, 60px)");
    });
  });
});
