// Ported from recharts 3.11.3 src/component/Legend.tsx.
//
// MINIMAL PORT — renders the legend into the wrapper via a Portal, dispatches the
// legend settings + measured size into the store, and positions the wrapper div.
// Deferred (documented): custom `content` element cloning (a function content is
// supported), React.memo. Solid deviations: createPortal →
// `<Portal mount>`; useLayoutEffect dispatches → createEffect; hooks return
// accessors; `className`→`class`, React CSSProperties → JSX.CSSProperties.
//
// The size dispatcher is mounted only while the legend reports its size (3.10.1
// src/component/Legend.tsx:304-305, 376), so a reactive `position`/`portal` moves it
// in and out and the size is reset to 0 whenever it unmounts (:251-255).
import { createEffect, createMemo, Show } from "solid-js";
import { JSX, Portal } from "@solidjs/web";
import {
  ContentType,
  DefaultLegendContent,
  HorizontalAlignmentType,
  LegendItemSorter,
  LegendPayload,
  Props as DefaultLegendContentProps,
  VerticalAlignmentType,
} from "./DefaultLegendContent";
import { Margin } from "../util/types";
import { getUniqPayload, UniqueOption } from "../util/payload/getUniqPayload";
import { useLegendPayload } from "../context/legendPayloadContext";
import { useLegendPortal } from "../context/legendPortalContext";
import type { ElementOffset } from "../util/useElementOffset";
import { useElementSize } from "../util/useElementSize";
import { useChartHeight, useChartWidth, useMargin } from "../context/chartLayoutContext";
import { useAppSelector, useAppStore } from "../state/hooks";
import {
  getCartesianPosition,
  isOutsidePosition,
  type CartesianPosition,
} from "../cartesian/getCartesianPosition";
import { cartesianPositionToCSSTranslate } from "../cartesian/cartesianPositionToCSSTranslate";
import { selectLegendArea } from "../state/selectors/selectLegendArea";
import { selectChartViewBox } from "../state/selectors/selectChartOffsetInternal";
import { unregisterOnCleanup } from "../state/unregisterOnCleanup";
import type { RechartsRootState } from "../state/store";
import type { CartesianLayout, Size } from "../util/types";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { useRechartsTheme } from "../theme/RechartsThemeContext";

function defaultUniqBy(entry: LegendPayload): string | undefined {
  return entry.value;
}

/** number → "<n>px", string → as-is, undefined → "auto". */
function toCssLength(value: number | string | undefined): string {
  if (value == null) {
    return "auto";
  }
  return typeof value === "number" ? `${value}px` : value;
}

export type LegendProps = Omit<DefaultLegendContentProps, "payload" | "layout"> & {
  content?: ContentType;
  wrapperStyle?: JSX.CSSProperties;
  width?: number | string;
  height?: number | string;
  payloadUniqBy?: UniqueOption<LegendPayload>;
  onBBoxUpdate?: (box: ElementOffset | null) => void;
  portal?: HTMLElement | null;
  itemSorter?: LegendItemSorter | null;
  layout?: CartesianLayout | "auto";
  position?: CartesianPosition;
  offset?: number;
};

export const legendDefaultProps = {
  align: "center",
  iconSize: 14,
  inactiveColor: "#ccc",
  itemSorter: "value",
  labelStyle: {},
  layout: "auto",
  verticalAlign: "bottom",
  offset: 0,
} as const satisfies Partial<LegendProps>;

// Props passed to a function-form `content`. Mirrors recharts' ContentProps: the
// legend props plus chart-derived margin/dimensions and the final (sorted) payload.
type LegendContentProps = Omit<LegendProps, "layout"> & {
  layout: CartesianLayout;
  margin?: Margin;
  chartWidth?: number;
  chartHeight?: number;
  payload?: ReadonlyArray<LegendPayload>;
};

// Port of recharts' getWidthOrHeight: a horizontal legend takes an explicit width
// or falls back to the available chart width; a vertical legend takes an explicit height.
function getWidthOrHeight(
  layout: CartesianLayout | undefined,
  height: number | string | undefined,
  width: number | string | undefined,
  maxWidth: number,
): { height?: number | string; width?: number | string } | null {
  if (layout === "vertical" && height != null) {
    return { height };
  }
  if (layout === "horizontal") {
    return { width: width || maxWidth };
  }
  return null;
}

// Port of recharts' LegendSizeDispatcher (src/component/Legend.tsx:245-257). Mounted only
// while the legend reports its size: it dispatches the measurement while mounted and
// resets the size to 0 when it unmounts (the legend moved inside the plot area or into a
// portal), so the plot area stops reserving room for it.
function LegendSizeDispatcher(props: Size): JSX.Element {
  const store = useAppStore();
  createEffect(
    () => ({ width: props.width, height: props.height }),
    (size) => {
      store?.actions.legend.setLegendSize(size);
    },
  );
  unregisterOnCleanup(() => store?.actions.legend.setLegendSize({ width: 0, height: 0 }));
  return null;
}

function getLayoutForPosition(position: CartesianPosition | undefined): CartesianLayout {
  return position === "left" ||
    position === "right" ||
    position === "insideLeft" ||
    position === "insideRight"
    ? "vertical"
    : "horizontal";
}

function selectPositionViewBox(state: RechartsRootState, position: CartesianPosition | undefined) {
  if (position == null) {
    return null;
  }
  return isOutsidePosition(position) ? selectLegendArea(state) : selectChartViewBox(state);
}

function getOutsidePositionOffset(
  position: CartesianPosition | undefined,
  offset: number,
  box: Size,
): { top?: number; left?: number } {
  if (position === "top") return { top: box.height + offset };
  if (position === "bottom") return { top: -box.height - offset };
  if (position === "left") return { left: box.width + offset };
  if (position === "right") return { left: -box.width - offset };
  return {};
}

function getDefaultPosition(
  style: JSX.CSSProperties | undefined,
  props: {
    layout: CartesianLayout;
    align: HorizontalAlignmentType;
    verticalAlign: VerticalAlignmentType;
  },
  margin: Margin | undefined,
  chartWidth: number,
  chartHeight: number,
  box: Size,
): JSX.CSSProperties {
  const { layout, align, verticalAlign } = props;
  let hPos: JSX.CSSProperties = {};
  let vPos: JSX.CSSProperties = {};

  // When the user's wrapperStyle already pins a horizontal/vertical edge, the
  // computed position for that axis is skipped (recharts parity).
  if (style == null || (style.left == null && style.right == null)) {
    if (align === "center" && layout === "vertical") {
      hPos = { left: `${((chartWidth || 0) - box.width) / 2}px` };
    } else {
      hPos =
        align === "right"
          ? { right: `${margin?.right || 0}px` }
          : { left: `${margin?.left || 0}px` };
    }
  }

  if (style == null || (style.top == null && style.bottom == null)) {
    if (verticalAlign === "middle") {
      vPos = { top: `${((chartHeight || 0) - box.height) / 2}px` };
    } else {
      vPos =
        verticalAlign === "bottom"
          ? { bottom: `${margin?.bottom || 0}px` }
          : { top: `${margin?.top || 0}px` };
    }
  }

  return { ...hPos, ...vPos };
}

export const Legend = (props: LegendProps): JSX.Element => {
  const merged = resolveDefaultProps(props, legendDefaultProps);
  const theme = useRechartsTheme();
  const position = (): CartesianPosition | undefined => props.position ?? theme()?.legend?.position;
  const offset = (): number => props.offset ?? theme()?.legend?.offset ?? legendDefaultProps.offset;
  const wrapperStyle = createMemo((): JSX.CSSProperties | undefined => {
    const themedStyle = theme()?.legend?.wrapperStyle;
    return props.wrapperStyle == null && themedStyle == null
      ? undefined
      : { ...themedStyle, ...props.wrapperStyle };
  });
  const layout = (): CartesianLayout =>
    props.layout != null && props.layout !== "auto"
      ? props.layout
      : getLayoutForPosition(position());
  const store = useAppStore();
  const contextPayload = useLegendPayload();
  const legendPortalFromContext = useLegendPortal();
  const margin = useMargin();
  const chartWidth = useChartWidth();
  const chartHeight = useChartHeight();
  const positionViewBox = useAppSelector((state) => selectPositionViewBox(state, position()));
  const [lastBoundingBox, updateBoundingBox] = useElementSize({
    box: "border-box",
    initialSize: { width: 0, height: 0 },
    observe: true,
    // Ignore 1px changes, which could otherwise loop: the size of the element changes the layout around it
    threshold: 1,
    // The items may change the size of their content without resizing the wrapper
    get extraDependencies() {
      return [contextPayload()];
    },
  });

  // Push the legend settings into the store (drives the offset's legend space).
  createEffect(
    () => ({
      align: merged.align,
      layout: layout(),
      verticalAlign: merged.verticalAlign,
      itemSorter: merged.itemSorter,
      position: position(),
      offset: offset(),
    }),
    (settings) => {
      store?.actions.legend.setLegendSettings(settings);
    },
  );

  // The measured size is only reported for an outside position and when no portal is
  // supplied from props (nothing needs it otherwise), matching recharts.
  const shouldReportDimensions = createMemo(
    () => props.portal == null && (position() == null || isOutsidePosition(position())),
  );

  const portal = (): HTMLElement | null => props.portal ?? legendPortalFromContext();

  const finalPayload = createMemo<ReadonlyArray<LegendPayload>>(() =>
    getUniqPayload(contextPayload() ?? [], merged.payloadUniqBy, defaultUniqBy),
  );

  // Props handed to a function-form `content`. Built as a plain object (spreading
  // the Solid `merge()` proxy leaks a MERGE_SOURCE symbol and doesn't materialize
  // keys); reads finalPayload()/chart dims so the enclosing reactive insert re-runs
  // when the payload populates.
  const buildContentProps = (): LegendContentProps => {
    const w = chartWidth() ?? 0;
    const h = chartHeight() ?? 0;
    const m = margin();
    const maxWidth = w - (m?.left ?? 0) - (m?.right ?? 0);
    const widthOrHeight = getWidthOrHeight(layout(), merged.height, merged.width, maxWidth);
    return {
      align: merged.align,
      iconSize: merged.iconSize,
      inactiveColor: merged.inactiveColor,
      itemSorter: merged.itemSorter,
      labelStyle: merged.labelStyle,
      layout: layout(),
      verticalAlign: merged.verticalAlign,
      content: merged.content,
      offset: offset(),
      ...(merged.iconType == null ? {} : { iconType: merged.iconType }),
      ...(merged.formatter == null ? {} : { formatter: merged.formatter }),
      ...(merged.onClick == null ? {} : { onClick: merged.onClick }),
      ...(merged.onMouseEnter == null ? {} : { onMouseEnter: merged.onMouseEnter }),
      ...(merged.onMouseLeave == null ? {} : { onMouseLeave: merged.onMouseLeave }),
      ...(wrapperStyle() == null ? {} : { wrapperStyle: wrapperStyle() }),
      ...(merged.payloadUniqBy == null ? {} : { payloadUniqBy: merged.payloadUniqBy }),
      ...(merged.portal == null ? {} : { portal: merged.portal }),
      ...(position() == null ? {} : { position: position() }),
      ...widthOrHeight,
      margin: m,
      chartWidth: w,
      chartHeight: h,
      payload: finalPayload(),
    };
  };

  const outerStyle = (): JSX.CSSProperties => {
    if (props.portal != null) {
      return wrapperStyle() ?? {};
    }
    const w = chartWidth();
    const h = chartHeight();
    const m = margin();
    const maxWidth = (w ?? 0) - (m?.left ?? 0) - (m?.right ?? 0);
    const widthOrHeight = getWidthOrHeight(layout(), merged.height, merged.width, maxWidth);
    const vb = positionViewBox();
    const positionResult =
      position() == null || vb == null
        ? null
        : getCartesianPosition({
            viewBox: vb,
            position: position(),
            offset: offset(),
          });
    const outsideOffset = getOutsidePositionOffset(position(), offset(), lastBoundingBox());
    const positionStyle: JSX.CSSProperties = positionResult
      ? {
          width: "max-content",
          height: "max-content",
          "max-width": toCssLength(
            layout() === "vertical" ? (vb?.width ?? 0) / 2 : (vb?.width ?? 0),
          ),
          "max-height": toCssLength(
            layout() === "horizontal" ? (vb?.height ?? 0) / 2 : (vb?.height ?? 0),
          ),
          "overflow-y": "auto",
          top: toCssLength(positionResult.y + (outsideOffset.top ?? 0)),
          left: toCssLength(positionResult.x + (outsideOffset.left ?? 0)),
          transform: cartesianPositionToCSSTranslate(
            positionResult.horizontalAnchor,
            positionResult.verticalAnchor,
          ),
        }
      : getDefaultPosition(
          wrapperStyle(),
          { layout: layout(), align: merged.align, verticalAlign: merged.verticalAlign },
          m,
          w ?? 0,
          h ?? 0,
          lastBoundingBox(),
        );
    return {
      position: "absolute",
      // Matches recharts: a horizontal legend without an explicit width fills the
      // available chart width (maxWidth) via getWidthOrHeight; otherwise "auto".
      width: toCssLength(widthOrHeight?.width ?? merged.width),
      height: toCssLength(widthOrHeight?.height ?? merged.height),
      ...positionStyle,
      ...wrapperStyle(),
    };
  };

  return (
    <Show
      when={
        portal() != null &&
        contextPayload() != null &&
        chartWidth() != null &&
        chartHeight() != null &&
        (position() == null || positionViewBox() != null)
          ? portal()
          : null
      }
    >
      {(mount) => (
        <Portal mount={mount()}>
          <div class="recharts-legend-wrapper" style={outerStyle()} ref={updateBoundingBox}>
            <Show when={shouldReportDimensions()}>
              <LegendSizeDispatcher
                width={lastBoundingBox().width}
                height={lastBoundingBox().height}
              />
            </Show>
            <Show
              when={typeof merged.content === "function" ? merged.content : null}
              fallback={
                <DefaultLegendContent
                  payload={finalPayload()}
                  iconSize={merged.iconSize}
                  iconType={merged.iconType}
                  layout={layout()}
                  align={merged.align}
                  verticalAlign={merged.verticalAlign}
                  inactiveColor={merged.inactiveColor}
                  formatter={merged.formatter}
                  labelStyle={merged.labelStyle}
                  onClick={merged.onClick}
                  onMouseEnter={merged.onMouseEnter}
                  onMouseLeave={merged.onMouseLeave}
                />
              }
            >
              {(contentFn) => <>{contentFn()(buildContentProps())}</>}
            </Show>
          </div>
        </Portal>
      )}
    </Show>
  );
};
