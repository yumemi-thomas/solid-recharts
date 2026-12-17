// Ported from recharts 3.11.3 src/chart/RechartsWrapper.tsx.
//
// FULLY WIRED (the original render-only scaffold has since grown the real
// behavior): mouse/keyboard/touch event dispatch, cross-chart synchronisation,
// ResponsiveContainer-context sizing, and the tooltip/legend portal contexts.
// Renders the `recharts-wrapper` div + `ReportChartSize` (which drives the
// Surface dimensions) + children.
import { createEffect, createSignal, flush, onCleanup, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ReportChartSize } from "../context/chartLayoutContext";
import { TooltipPortalContext } from "../context/tooltipPortalContext";
import { LegendPortalContext } from "../context/legendPortalContext";
import { useResponsiveContainerContext } from "../component/ResponsiveContainer";
import { useAppStore } from "../state/hooks";
import {
  dispatchKeyDown,
  handleBlurEvent,
  handleFocusEvent,
} from "../state/keyboardEventsMiddleware";
import { dispatchExternalEvent } from "../state/externalEventsMiddleware";
import {
  dispatchMouseClick,
  dispatchMouseLeaveChart,
  dispatchMouseMove,
} from "../state/mouseEventsMiddleware";
import { dispatchTouchMove } from "../state/touchEventsMiddleware";
import { selectTooltipEventType } from "../state/selectors/selectTooltipEventType";
import { useRechartsTheme } from "../theme/RechartsThemeContext";
import { isWellBehavedNumber } from "../util/isWellBehavedNumber";
import { useElementSize } from "../util/useElementSize";
import type { ExternalMouseEvents } from "./types";
import type { Percent } from "../util/types";
import type { ExternalEventActionPayload } from "../state/externalEventsMiddleware";
import { useSynchronisedEventsFromOtherCharts } from "../synchronisation/useChartSynchronisation";
import { createMouseBoundary } from "../util/mouseBoundary";

export interface RechartsWrapperProps extends ExternalMouseEvents {
  children: JSX.Element;
  width: number | Percent | undefined;
  height: number | Percent | undefined;
  responsive: boolean;
  class?: string;
  style?: JSX.CSSProperties;
  ref?: HTMLDivElement | ((el: HTMLDivElement) => void);
  dispatchTouchEvents?: boolean;
}

/** A width/height as a CSS length: Solid's `style` takes strings with units, so a number is px. */
function cssLength(value: number | Percent | undefined): string | undefined {
  if (value == null) {
    return undefined;
  }
  if (value === 0) {
    return "0";
  }
  return typeof value === "number" ? `${value}px` : value;
}

/**
 * A chart dimension from the style prop. Solid's style values are strings, and recharts measures a string
 * length (also "400px") from the DOM (RechartsWrapper.tsx:136-143, 176-183): a number of px goes through the
 * `width` / `height` props.
 */
function styleDimension(value: JSX.CSSProperties["width"]): number | string | undefined {
  return value ?? undefined;
}

/**
 * A chart dimension from the theme. A recharts theme gives a number of px, which a Solid style spells "400px";
 * the theme has no props to take a number instead, so that is a number here. Other lengths are measured.
 */
function themeDimension(value: JSX.CSSProperties["width"]): number | string | undefined {
  if (typeof value !== "string") {
    return value ?? undefined;
  }
  const pixels = /^\s*(\d*\.?\d+)(px)?\s*$/.exec(value);
  return pixels == null ? value : Number(pixels[1]);
}

function getNumberOrZero(value: number | string | undefined): number {
  return typeof value === "number" ? value : 0;
}

/**
 * Is the given event target the chart's own surface?
 *
 * The main chart surface is the element that the keyboard accessibility layer makes focusable, and
 * Sankey renders its own surface the same way. The default legend also renders a surface of its
 * own, but that one is not focusable and never receives a key event.
 *
 * @param target the `target` of a keyboard event
 * @returns true when the event was aimed at the chart surface
 */
function isChartSurface(target: EventTarget | null): boolean {
  return target instanceof Element && target.matches("svg.recharts-surface");
}

const isWrapperMouseEvent = (
  event: Event,
): event is MouseEvent & { currentTarget: HTMLDivElement } =>
  event instanceof MouseEvent && event.currentTarget instanceof HTMLDivElement;

export const RechartsWrapper = (props: RechartsWrapperProps): JSX.Element => {
  // The wrapper div doubles as the Tooltip's portal target (as in recharts, where
  // the same node is passed to setTooltipPortal). The ref sets a signal that the
  // TooltipPortalContext exposes reactively, then forwards to the caller's ref.
  const [tooltipPortal, setTooltipPortal] = createSignal<HTMLElement | null>(null);
  const store = useAppStore();
  const theme = useRechartsTheme();
  const responsiveContainerCalculations = useResponsiveContainerContext();

  // Subscribe this chart to cross-chart synchronisation (tooltip + brush). No-op
  // unless a syncId is set; creates the chart's event-emitter symbol.
  useSynchronisedEventsFromOtherCharts(tooltipPortal);

  const width = (): number | Percent | undefined =>
    responsiveContainerCalculations != null && responsiveContainerCalculations.width > 0
      ? responsiveContainerCalculations.width
      : props.width;

  const height = (): number | Percent | undefined =>
    responsiveContainerCalculations != null && responsiveContainerCalculations.height > 0
      ? responsiveContainerCalculations.height
      : props.height;

  // The theme overrides the defaults above it, but not an explicit size or style.
  // A `style.width` / `style.height` overrides the `width` / `height` props in the CSS, while the
  // chart is still laid out from the props first (`divWidth` / `divHeight` below).
  const wrapperStyle = (): JSX.CSSProperties => ({
    position: "relative",
    cursor: "default",
    ...theme()?.chart,
    ...(width() == null ? {} : { width: cssLength(width()) }),
    ...(height() == null ? {} : { height: cssLength(height()) }),
    ...props.style,
  });

  const divWidth = (): number | string | undefined =>
    width() ?? styleDimension(props.style?.width) ?? themeDimension(theme()?.chart?.width);
  const divHeight = (): number | string | undefined =>
    height() ?? styleDimension(props.style?.height) ?? themeDimension(theme()?.chart?.height);

  // recharts spreads these onto the div as attributes (RechartsWrapper.tsx:418-420), which a div's JSX type
  // does not list: a spread record is how they reach it.
  const wrapperSizeAttributes = (): {
    width: number | string | undefined;
    height: number | string | undefined;
  } => ({
    width: divWidth(),
    height: divHeight(),
  });

  // Percentages and other CSS lengths are read from the DOM, once, unless the chart is responsive.
  // Without any size the chart renders no SVG (intentional for backwards compatibility).
  const isMeasured = (): boolean =>
    props.responsive || typeof divWidth() === "string" || typeof divHeight() === "string";

  const [measuredSize, setMeasuredElement] = useElementSize({
    box: "content-box",
    get initialSize() {
      // recharts starts a responsive chart at the number in its merged style (RechartsWrapper.tsx:127-134):
      // the style wins over the props, which win over the theme, and a string length starts at 0.
      return props.responsive
        ? {
            width: getNumberOrZero(
              props.style?.width ?? width() ?? themeDimension(theme()?.chart?.width),
            ),
            height: getNumberOrZero(
              props.style?.height ?? height() ?? themeDimension(theme()?.chart?.height),
            ),
          }
        : { width: getNumberOrZero(divWidth()), height: getNumberOrZero(divHeight()) };
    },
    get observe() {
      return props.responsive;
    },
    // Without ResizeObserver (for example in jsdom) keep the size from props instead of measuring zero
    measureWithoutResizeObserver: false,
  });
  createEffect(() => (isMeasured() ? tooltipPortal() : null), setMeasuredElement);

  const reportedWidth = (): number | undefined => {
    const declared = divWidth();
    if (isMeasured()) {
      return measuredSize().width;
    }
    return typeof declared === "number" ? declared : undefined;
  };
  const reportedHeight = (): number | undefined => {
    const declared = divHeight();
    if (isMeasured()) {
      return measuredSize().height;
    }
    return typeof declared === "number" ? declared : undefined;
  };

  // Not in the ref: that runs before the element is in the document, where it has no layout.
  createEffect(tooltipPortal, (el) => {
    const scale = el == null ? NaN : el.getBoundingClientRect().width / el.offsetWidth;
    if (isWellBehavedNumber(scale)) {
      store?.actions.layout.setScale(scale);
    }
  });

  const setWrapperRef = (el: HTMLDivElement) => {
    setTooltipPortal(el);
    el.addEventListener("mouseover", handleMouseOverCapture, {
      capture: true,
      signal: wrapperListeners.signal,
    });
    const forwarded = props.ref;
    if (typeof forwarded === "function") {
      forwarded(el);
    }
  };

  const dispatchExternalMouseHandler = (
    handler: ExternalMouseEvents[keyof Pick<
      ExternalMouseEvents,
      | "onClick"
      | "onContextMenu"
      | "onDoubleClick"
      | "onMouseDown"
      | "onMouseEnter"
      | "onMouseLeave"
      | "onMouseMove"
      | "onMouseUp"
    >],
    event: MouseEvent,
  ): void => {
    if (store != null) {
      const payload: ExternalEventActionPayload<MouseEvent> = { handler, reactEvent: event };
      dispatchExternalEvent(store, payload);
    }
  };

  const dispatchExternalTouchHandler = (
    handler: ExternalMouseEvents[keyof Pick<
      ExternalMouseEvents,
      "onTouchStart" | "onTouchMove" | "onTouchEnd"
    >],
    event: TouchEvent,
  ): void => {
    if (store != null) {
      const payload: ExternalEventActionPayload<TouchEvent> = { handler, reactEvent: event };
      dispatchExternalEvent(store, payload);
    }
  };

  const handleMouseMove = (event: MouseEvent & { currentTarget: HTMLDivElement }): void => {
    if (store == null) {
      return;
    }
    dispatchMouseMove(store, {
      clientX: event.clientX,
      clientY: event.clientY,
      currentTarget: event.currentTarget,
    });
    dispatchExternalMouseHandler(props.onMouseMove, event);
  };

  const handleMouseEnter = (event: MouseEvent & { currentTarget: HTMLDivElement }): void => {
    if (store == null) {
      return;
    }
    dispatchMouseMove(store, {
      clientX: event.clientX,
      clientY: event.clientY,
      currentTarget: event.currentTarget,
    });
    dispatchExternalMouseHandler(props.onMouseEnter, event);
  };

  const hideTooltip = (): void => {
    if (store != null) {
      dispatchMouseLeaveChart(store);
      flush();
    }
  };

  // Set from a touch tap until the next pointer interaction outside of the chart.
  let touchTap: AbortController | null = null;
  const abortTouchTap = (): void => {
    touchTap?.abort();
    touchTap = null;
  };
  onCleanup(abortTouchTap);

  /**
   * A tap can generate a mouseleave as the browser restores the mouse cursor's hover target.
   * Keep the tapped value until a pointer interaction outside the chart.
   */
  const keepTooltipAfterTap = (chart: HTMLDivElement): void => {
    abortTouchTap();
    const controller = new AbortController();
    touchTap = controller;
    const releaseTap = (event: PointerEvent): void => {
      if (event.composedPath().includes(chart)) {
        return;
      }
      abortTouchTap();
      hideTooltip();
    };
    const options = { capture: true, signal: controller.signal };
    chart.ownerDocument.addEventListener("pointerdown", releaseTap, options);
    chart.ownerDocument.addEventListener("pointermove", releaseTap, options);
  };

  const usesAxisHover = (): boolean =>
    untrack(() => {
      const settings = store?.state.tooltip.settings;
      return (
        store != null &&
        settings?.trigger === "hover" &&
        selectTooltipEventType(store.state, settings.shared) === "axis"
      );
    });

  const handleMouseLeave = (event: MouseEvent & { currentTarget: HTMLDivElement }): void => {
    if (touchTap == null) {
      hideTooltip();
    }
    if (store != null) {
      dispatchExternalMouseHandler(props.onMouseLeave, event);
    }
  };

  // React derives `onMouseEnter` / `onMouseLeave` from `mouseover` / `mouseout` (so the ported specs
  // dismiss with `fireEvent.mouseOut`), and so does this boundary: Chromium sends no native `mouseleave`
  // when the pointer leaves the chart straight from an element inserted under it (the active dot).
  const boundary = createMouseBoundary<MouseEvent & { currentTarget: HTMLDivElement }>(
    handleMouseEnter,
    handleMouseLeave,
  );

  // React dispatches the enter events it derives from one `mouseover` from the outermost element inward,
  // so recharts runs the chart's onMouseEnter before an item's (RechartsWrapper.tsx:290-296, 441;
  // Pie.tsx:1044). An item's boundary is a delegated handler too, and Solid runs those from the target
  // outward, so the chart's boundary also listens in the capture phase. The delegated `onMouseOver`
  // stays for a target portaled out of the wrapper's DOM; the boundary ignores a second enter.
  const handleMouseOverCapture = (event: Event): void => {
    if (isWrapperMouseEvent(event)) {
      boundary.onMouseOver(event);
    }
  };
  const wrapperListeners = new AbortController();
  onCleanup(() => wrapperListeners.abort());

  const dispatchExternalMouseEvent = (
    handler: RechartsWrapperProps["onClick"],
    event: MouseEvent,
  ): void => {
    dispatchExternalMouseHandler(handler, event);
  };

  const handleClick = (event: MouseEvent & { currentTarget: HTMLDivElement }): void => {
    if (store == null) {
      return;
    }
    if ("pointerType" in event && event.pointerType === "touch" && usesAxisHover()) {
      keepTooltipAfterTap(event.currentTarget);
    }
    dispatchMouseClick(store, {
      clientX: event.clientX,
      clientY: event.clientY,
      currentTarget: event.currentTarget,
    });
    dispatchExternalMouseHandler(props.onClick, event);
  };

  const handleContextMenu = (event: MouseEvent): void => {
    dispatchExternalMouseEvent(props.onContextMenu, event);
  };

  const handleDoubleClick = (event: MouseEvent): void => {
    dispatchExternalMouseEvent(props.onDoubleClick, event);
  };

  const handleMouseDown = (event: MouseEvent): void => {
    dispatchExternalMouseEvent(props.onMouseDown, event);
  };

  const handleMouseUp = (event: MouseEvent): void => {
    dispatchExternalMouseEvent(props.onMouseUp, event);
  };

  const handleTouchMove = (event: TouchEvent & { currentTarget: HTMLDivElement }): void => {
    if (store == null) {
      return;
    }
    if (props.dispatchTouchEvents !== false) {
      dispatchTouchMove(store, event);
    }
    dispatchExternalTouchHandler(props.onTouchMove, event);
  };

  const handleTouchStart = (event: TouchEvent): void => {
    if (store != null) {
      dispatchExternalTouchHandler(props.onTouchStart, event);
    }
  };

  const handleTouchEnd = (event: TouchEvent): void => {
    if (store != null) {
      dispatchExternalTouchHandler(props.onTouchEnd, event);
    }
  };

  // Keyboard tooltip navigation (the Solid replacement for keyboardEventsMiddleware):
  // arrow keys move the active index, Enter toggles, focus/blur seed/clear it.
  const handleKeyDown = (event: KeyboardEvent): void => {
    // With Alt, Ctrl or Meta held the key is a browser or OS shortcut (Alt+ArrowLeft goes back,
    // Cmd+ArrowLeft too on macOS), so leave it alone entirely: no preventDefault and no tooltip move.
    if (store == null || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    // The keyboard accessibility layer moves the tooltip on these keys, so consume their browser
    // default (page scroll on Safari) instead of letting both happen. Only when the key was aimed at
    // the chart's own surface: the wrapper also hosts custom children (a custom legend, a custom
    // tooltip) whose buttons, links and inputs must keep working.
    if (
      store.state.rootProps.accessibilityLayer !== false &&
      isChartSurface(event.target) &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Enter")
    ) {
      event.preventDefault();
    }
    dispatchKeyDown(store, event.key);
  };
  const onFocus = (): void => {
    if (store != null) {
      handleFocusEvent(store);
    }
  };
  const onBlur = (): void => {
    if (store != null) {
      handleBlurEvent(store);
    }
  };

  return (
    <TooltipPortalContext value={tooltipPortal}>
      <LegendPortalContext value={tooltipPortal}>
        <ReportChartSize width={reportedWidth()} height={reportedHeight()} />
        <div
          {...wrapperSizeAttributes()}
          class={["recharts-wrapper", props.class]}
          style={wrapperStyle()}
          ref={setWrapperRef}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
          onDblClick={handleDoubleClick}
          onMouseDown={handleMouseDown}
          onMouseOver={boundary.onMouseOver}
          onMouseEnter={boundary.onMouseEnter}
          onMouseMove={handleMouseMove}
          onMouseOut={boundary.onMouseOut}
          onMouseLeave={boundary.onMouseLeave}
          onMouseUp={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onKeyDown={handleKeyDown}
          // The surface inside takes the focus, and `focus` and `blur` do not bubble.
          onFocusIn={onFocus}
          onFocusOut={onBlur}
        >
          {props.children}
        </div>
      </LegendPortalContext>
    </TooltipPortalContext>
  );
};
