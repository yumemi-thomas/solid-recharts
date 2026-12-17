// Ported from recharts 3.11.3 src/cartesian/ReferenceDot.tsx.
//
// Draws a circle at a DATA coordinate (x, y), mapped to pixels through the
// cartesian scale spine (CartesianScaleHelperImpl over the x/y RechartsScales).
//
// Deviations:
//  - The registered settings carry a generated `id` (proxy-safe removal).
//  - Mouse handlers are wrapped props-first (`(dotProps, e)`) on the default dot
//    via adaptEventHandlers (recharts does this inside Dot; the port's Dot
//    forwards raw delegated handlers).
//  - There is no element form of `shape` (a Solid element can't be cloned): use the render function.
import { createMemo, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Layer } from "../container/Layer";
import { Dot, type DotProps } from "../shape/Dot";
import {
  CartesianLabelContextProvider,
  CartesianLabelFromLabelProp,
  type ImplicitLabelType,
} from "../component/Label";
import { isNumOrStr } from "../util/DataUtils";
import { IfOverflow } from "../util/IfOverflow";
import type { ReferenceDotSettings } from "../state/referenceElementsSlice";
import { useAppSelector, useAppStore } from "../state/hooks";
import { selectAxisScale } from "../state/selectors/axisSelectors";
import { useIsPanorama } from "../context/PanoramaContext";
import { useClipPathId } from "../container/ClipPathProvider";
import { svgPropertiesAndEventsKeepCase } from "../util/svgPropertiesAndEvents";
import { adaptEventHandlers } from "../util/adaptEventHandlers";
import { useUniqueId } from "../util/useUniqueId";
import type { AxisId } from "../state/cartesianAxisSlice";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import type { Coordinate } from "../util/types";
import { CartesianScaleHelperImpl } from "../util/scale/CartesianScaleHelper";
import { type ColorStyles2D, useThemeFillObject, withFillColor } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import type { RechartsFill } from "../fill/RechartsFill";
import { splitFill, useFillPaint } from "../fill/fillDefinitions";
import { isWellBehavedNumber } from "../util/isWellBehavedNumber";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { registerInStore } from "../state/registerInStore";

type ReferenceCoordinateValue = number | string;

/**
 * ReferenceDot mouse handlers are called props-first: `(dotProps, event)` (recharts parity).
 * The event's `currentTarget` is the rendered `<circle>`, so the event satisfies
 * `SVGMousePointer` and can be passed to {@link getRelativeCoordinate} directly.
 */
export type ReferenceDotEventHandler = (
  dotProps: DotProps,
  event: MouseEvent & { currentTarget: SVGCircleElement },
) => void;

/** Touch variant of {@link ReferenceDotEventHandler} — also called props-first. */
export type ReferenceDotTouchEventHandler = (
  dotProps: DotProps,
  event: TouchEvent & { currentTarget: SVGCircleElement },
) => void;

export interface ReferenceDotProps<
  XValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
  YValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
> {
  /**
   * The fill of the dot. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * If the fill object has no `color`, the definition gets the theme color.
   *
   * @example <ReferenceDot x={1} y={2} fill={{ definition: linearGradient(gradients.fadeDown) }} />
   */
  fill?: string | RechartsFill;
  /** The radius of the dot in pixels. @defaultValue 10 */
  r?: number;
  /** The x-coordinate (data space) of the center of the dot. */
  x?: XValueType;
  /** The y-coordinate (data space) of the center of the dot. */
  y?: YValueType;
  /** The id of the corresponding y-axis. @defaultValue 0 */
  yAxisId?: AxisId;
  /** The id of the corresponding x-axis. @defaultValue 0 */
  xAxisId?: AxisId;
  /** Defines how to draw the dot when it overflows the plot area. @defaultValue 'discard' */
  ifOverflow?: IfOverflow;
  /** Custom render function for the dot shape. */
  shape?: (props: DotProps) => JSX.Element;
  /**
   * A single label rendered around the dot. An object gives the props of a single Label component,
   * such as `value` and `position`.
   * @defaultValue false
   * @example <ReferenceDot x={10} y={20} label={{ value: "Target", position: "top" }} />
   */
  label?: ImplicitLabelType;
  /** Stacking order within the chart's z-index system. @defaultValue DefaultZIndexes.scatter */
  zIndex?: number;
  class?: string;
  children?: JSX.Element;
  /** The customized event handler of click on the dot. */
  onClick?: ReferenceDotEventHandler;
  /** The customized event handler of mousedown on the dot. */
  onMouseDown?: ReferenceDotEventHandler;
  /** The customized event handler of mouseup on the dot. */
  onMouseUp?: ReferenceDotEventHandler;
  /** The customized event handler of mouseover on the dot. */
  onMouseOver?: ReferenceDotEventHandler;
  /** The customized event handler of mouseout on the dot. */
  onMouseOut?: ReferenceDotEventHandler;
  /** The customized event handler of mouseenter on the dot. */
  onMouseEnter?: ReferenceDotEventHandler;
  /** The customized event handler of mousemove on the dot. */
  onMouseMove?: ReferenceDotEventHandler;
  /** The customized event handler of mouseleave on the dot. */
  onMouseLeave?: ReferenceDotEventHandler;
  /** The customized event handler of touchstart on the dot. */
  onTouchStart?: ReferenceDotTouchEventHandler;
  /** The customized event handler of touchmove on the dot. */
  onTouchMove?: ReferenceDotTouchEventHandler;
  /** The customized event handler of touchend on the dot. */
  onTouchEnd?: ReferenceDotTouchEventHandler;
}

export type Props<
  XValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
  YValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
> = Omit<
  DotProps,
  | "cx"
  | "cy"
  | "clipDot"
  | "class"
  | "fill"
  // Redeclared above with the recharts props-first `(dotProps, event)` signature.
  | "onClick"
  | "onMouseDown"
  | "onMouseUp"
  | "onMouseOver"
  | "onMouseOut"
  | "onMouseEnter"
  | "onMouseMove"
  | "onMouseLeave"
  | "onTouchStart"
  | "onTouchMove"
  | "onTouchEnd"
> &
  ReferenceDotProps<XValueType, YValueType>;

/** Props after the fill object is split off: `fill` is the base color. */
type StringFillProps = Omit<Props, "fill"> & { fill?: string };

function ReportReferenceDot(props: ReferenceDotSettings): JSX.Element {
  const store = useAppStore();
  if (store != null) {
    registerInStore<ReferenceDotSettings>(
      () => ({
        id: props.id,
        xAxisId: props.xAxisId,
        yAxisId: props.yAxisId,
        ifOverflow: props.ifOverflow,
        x: props.x,
        y: props.y,
        r: props.r,
      }),
      {
        add: (next) => store.actions.referenceElements.addDot(next),
        // No replace action on the slice; a change is remove-then-add (recharts idiom).
        replace: (prev, next) => {
          store.actions.referenceElements.removeDot(prev);
          store.actions.referenceElements.addDot(next);
        },
        remove: (prev) => store.actions.referenceElements.removeDot(prev),
      },
    );
  }

  return null;
}

const renderDot = (option: Props["shape"], props: DotProps): JSX.Element => {
  if (typeof option === "function") {
    return option(props);
  }
  // recharts' Dot rewraps its event handlers props-first via adaptEventHandlers
  // (a user's onClick is called `(dotProps, event)`); the port's Dot forwards raw
  // delegated handlers, so the wrapping happens here on the default-dot branch
  // (a custom `shape` receives the raw props, as in recharts).
  const dotProps: DotProps = { ...props, class: "recharts-reference-dot-dot" };
  return (
    <Dot {...dotProps} {...(adaptEventHandlers(dotProps) ?? {})} cx={props.cx} cy={props.cy} />
  );
};

const referenceDotDefaultProps = {
  ifOverflow: "discard",
  xAxisId: 0,
  yAxisId: 0,
  r: 10,
  label: false,
  zIndex: DefaultZIndexes.scatter,
} as const satisfies Partial<Props>;

const defaultLegacyReferenceDotThemeProps: ColorStyles2D = {
  fill: "#fff",
  stroke: "#ccc",
  fillOpacity: 1,
  strokeWidth: 1,
};

function ReferenceDotImpl(props: Props): JSX.Element {
  // From here on, `fill` is the base color
  const colorProps: StringFillProps = merge(omit(props, "fill"), {
    get fill() {
      return splitFill(props.fill).color;
    },
  });
  const themeProps = useBackwardsCompatibleTheme<StringFillProps>(
    (theme) => withFillColor(theme.reference),
    () => colorProps,
    defaultLegacyReferenceDotThemeProps,
  );
  const resolvedProps = createMemo(() =>
    resolveDefaultProps(themeProps(), referenceDotDefaultProps),
  );
  // Without a fill of its own, the dot paints with the fill object of the theme, if there is one
  const themeFillObject = useThemeFillObject((theme) => theme.reference);
  const size = (): number => 2 * resolvedProps().r;
  const background = useFillPaint(
    () => props.fill ?? themeFillObject(),
    () => resolvedProps().fill,
    "recharts-reference-dot-fill",
    // the definition paints one circle
    () => ({ width: size(), height: size() }),
  );

  const clipPathId = useClipPathId();
  const isPanorama = useIsPanorama();
  const xAxisScale = useAppSelector((s) =>
    selectAxisScale(s, "xAxis", resolvedProps().xAxisId, isPanorama),
  );
  const yAxisScale = useAppSelector((s) =>
    selectAxisScale(s, "yAxis", resolvedProps().yAxisId, isPanorama),
  );

  const coordinate = createMemo<Coordinate | null>(() => {
    const { x, y, ifOverflow } = resolvedProps();
    const xs = xAxisScale();
    const ys = yAxisScale();
    if (!isNumOrStr(x) || !isNumOrStr(y) || xs == null || ys == null) {
      return null;
    }
    const cx = xs.map(x, { position: "middle" });
    const cy = ys.map(y, { position: "middle" });
    // don't render the dot if the scale can't compute a result that makes sense
    if (!isWellBehavedNumber(cx) || !isWellBehavedNumber(cy)) {
      return null;
    }
    const result: Coordinate = { x: cx, y: cy };
    const scales = new CartesianScaleHelperImpl({ x: xs, y: ys });
    if (ifOverflow === "discard" && !scales.isInRange(result)) {
      return null;
    }
    return result;
  });

  // Reads all the reactive props in one tracking scope, so the Show callback has no untracked reads.
  const rendered = createMemo<{ dot: DotProps; center: Coordinate } | null>(() => {
    const center = coordinate();
    if (center == null) {
      return null;
    }
    const dot = resolvedProps();
    const ownProps = omit(dot, "children", "label", "shape");
    const clipPath = dot.ifOverflow === "hidden" ? `url(#${clipPathId})` : undefined;
    return {
      center,
      dot: {
        clipPath,
        ...svgPropertiesAndEventsKeepCase({ ...ownProps }),
        fill: background.paint(),
        cx: center.x,
        cy: center.y,
        r: dot.r,
      },
    };
  });

  return (
    <Show when={rendered()}>
      {(p) => (
        <ZIndexLayer zIndex={resolvedProps().zIndex}>
          <Layer class={["recharts-reference-dot", props.class]}>
            <Show when={background.hasDefinition()}>
              <defs>{background.renderDefinition()}</defs>
            </Show>
            {renderDot(props.shape, p().dot)}
            <CartesianLabelContextProvider
              x={p().center.x - resolvedProps().r}
              y={p().center.y - resolvedProps().r}
              width={size()}
              height={size()}
              upperWidth={size()}
              lowerWidth={size()}
            >
              <CartesianLabelFromLabelProp label={resolvedProps().label} />
              {props.children}
            </CartesianLabelContextProvider>
          </Layer>
        </ZIndexLayer>
      )}
    </Show>
  );
}

/**
 * Draws a circle on the chart at a data coordinate (the cartesian-aware version
 * of {@link Dot}). ReferenceDot maps the provided data coordinates to pixels
 * through the chart's scales.
 */
export function ReferenceDot<
  XValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
  YValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
>(props: Props<XValueType, YValueType>): JSX.Element {
  const resolvedProps = resolveDefaultProps<Props, typeof referenceDotDefaultProps>(
    props,
    referenceDotDefaultProps,
  );
  const id = useUniqueId("recharts-reference-dot");
  return (
    <>
      <ReportReferenceDot
        id={id}
        y={resolvedProps.y}
        x={resolvedProps.x}
        r={resolvedProps.r}
        yAxisId={resolvedProps.yAxisId}
        xAxisId={resolvedProps.xAxisId}
        ifOverflow={resolvedProps.ifOverflow}
      />
      <ReferenceDotImpl {...props} />
    </>
  );
}

ReferenceDot.displayName = "ReferenceDot";
