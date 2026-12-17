// Ported from recharts 3.11.3 src/cartesian/ReferenceArea.tsx.
//
// Draws a rectangle spanning a DATA-coordinate range (x1..x2, y1..y2), mapped to
// pixels through the cartesian scale spine. Omitted edges extend to the plot-area
// boundary (rangeMin/rangeMax of the corresponding scale).
//
// Deviations: the registered settings carry a generated `id` (proxy-safe removal), and
// there is no element form of `shape` (a Solid element can't be cloned): use the render function.
import { shallowEqual } from "../util/ShallowEqual";
import { createMemo, merge, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Layer } from "../container/Layer";
import {
  CartesianLabelContextProvider,
  CartesianLabelFromLabelProp,
  type ImplicitLabelType,
} from "../component/Label";
import { rectWithPoints } from "../util/CartesianUtils";
import { IfOverflow } from "../util/IfOverflow";
import { isNumOrStr } from "../util/DataUtils";
import { type RectangleProps, Rectangle } from "../shape/Rectangle";
import type { ReferenceAreaSettings } from "../state/referenceElementsSlice";
import { useAppSelector, useAppStore } from "../state/hooks";
import { selectAxisScale } from "../state/selectors/axisSelectors";
import { useIsPanorama } from "../context/PanoramaContext";
import { useClipPathId } from "../container/ClipPathProvider";
import { svgPropertiesAndEventsKeepCase } from "../util/svgPropertiesAndEvents";
import { useUniqueId } from "../util/useUniqueId";
import type { Coordinate, RectanglePosition } from "../util/types";
import { RechartsScale } from "../util/scale/RechartsScale";
import { CartesianScaleHelperImpl } from "../util/scale/CartesianScaleHelper";
import type { AxisId } from "../state/cartesianAxisSlice";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import { type ColorStyles2D, useThemeFillObject, withFillColor } from "../theme/themeFill";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import type { RechartsFill } from "../fill/RechartsFill";
import { splitFill, useFillPaint } from "../fill/fillDefinitions";
import { isWellBehavedNumber } from "../util/isWellBehavedNumber";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { registerInStore } from "../state/registerInStore";

type ReferenceCoordinateValue = number | string;

export interface ReferenceAreaProps<
  XValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
  YValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
> {
  /**
   * The fill of the area. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * If the fill object has no `color`, the definition gets the theme color.
   *
   * @example <ReferenceArea x1={1} x2={3} fill={{ color: "#ccc", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  /** Starting X-coordinate (data space). Extends to the left edge if undefined. */
  x1?: XValueType;
  /** Ending X-coordinate (data space). Extends to the right edge if undefined. */
  x2?: XValueType;
  /** Starting Y-coordinate (data space). Extends to the top edge if undefined. */
  y1?: YValueType;
  /** Ending Y-coordinate (data space). Extends to the bottom edge if undefined. */
  y2?: YValueType;
  /** The id of the corresponding y-axis. @defaultValue 0 */
  yAxisId?: AxisId;
  /** The id of the corresponding x-axis. @defaultValue 0 */
  xAxisId?: AxisId;
  /** Defines how to draw the area when it overflows the plot area. @defaultValue 'discard' */
  ifOverflow?: IfOverflow;
  /** Custom render function for the area shape. */
  shape?: (props: RectangleProps) => JSX.Element;
  /**
   * A single label rendered inside the area. An object gives the props of a single Label component,
   * such as `value` and `position`.
   * @defaultValue false
   * @example <ReferenceArea x1={10} x2={20} label={{ value: "Target", position: "insideTop" }} />
   */
  label?: ImplicitLabelType;
  /** Stacking order within the chart's z-index system. @defaultValue DefaultZIndexes.area */
  zIndex?: number;
  class?: string;
  children?: JSX.Element;
}

export type Props<
  XValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
  YValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
> = Omit<RectangleProps, "width" | "height" | "x" | "y" | "class" | "fill"> &
  ReferenceAreaProps<XValueType, YValueType>;

/** Props after the fill object is split off: `fill` is the base color. */
type StringFillProps = Omit<Props, "fill"> & { fill?: string };

const toCoordinate = (x: number | undefined, y: number | undefined): Coordinate | null =>
  isWellBehavedNumber(x) && isWellBehavedNumber(y) ? { x, y } : null;

const getRect = (
  hasX1: boolean,
  hasX2: boolean,
  hasY1: boolean,
  hasY2: boolean,
  xAxisScale: RechartsScale,
  yAxisScale: RechartsScale,
  props: { x1?: unknown; x2?: unknown; y1?: unknown; y2?: unknown; ifOverflow: IfOverflow },
): RectanglePosition | null => {
  const { x1, x2, y1, y2 } = props;

  if (Number.isNaN(x1) || Number.isNaN(x2) || Number.isNaN(y1) || Number.isNaN(y2)) {
    return null;
  }

  const p1 = toCoordinate(
    hasX1 ? xAxisScale.map(x1, { position: "start" }) : xAxisScale.rangeMin(),
    hasY1 ? yAxisScale.map(y1, { position: "start" }) : yAxisScale.rangeMin(),
  );
  const p2 = toCoordinate(
    hasX2 ? xAxisScale.map(x2, { position: "end" }) : xAxisScale.rangeMax(),
    hasY2 ? yAxisScale.map(y2, { position: "end" }) : yAxisScale.rangeMax(),
  );

  // don't render the area if the scale can't compute a result that makes sense
  if (p1 == null || p2 == null) {
    return null;
  }

  if (props.ifOverflow === "discard") {
    const scales = new CartesianScaleHelperImpl({ x: xAxisScale, y: yAxisScale });
    if (!scales.isInRange(p1) || !scales.isInRange(p2)) {
      return null;
    }
  }

  const rect = rectWithPoints(p1, p2);
  if (!isWellBehavedNumber(rect.width) || !isWellBehavedNumber(rect.height)) {
    return null;
  }
  return rect;
};

const renderRect = (option: ReferenceAreaProps["shape"], props: RectangleProps): JSX.Element => {
  if (typeof option === "function") {
    return option(props);
  }
  return <Rectangle {...props} class="recharts-reference-area-rect" />;
};

function ReportReferenceArea(props: ReferenceAreaSettings): JSX.Element {
  const store = useAppStore();
  if (store != null) {
    registerInStore<ReferenceAreaSettings>(
      () => ({
        id: props.id,
        xAxisId: props.xAxisId,
        yAxisId: props.yAxisId,
        ifOverflow: props.ifOverflow,
        x1: props.x1,
        x2: props.x2,
        y1: props.y1,
        y2: props.y2,
      }),
      {
        add: (next) => store.actions.referenceElements.addArea(next),
        // No replace action on the slice; a change is remove-then-add (recharts idiom).
        replace: (prev, next) => {
          store.actions.referenceElements.removeArea(prev);
          store.actions.referenceElements.addArea(next);
        },
        remove: (prev) => store.actions.referenceElements.removeArea(prev),
      },
    );
  }

  return null;
}

const referenceAreaDefaultProps = {
  ifOverflow: "discard",
  xAxisId: 0,
  yAxisId: 0,
  radius: 0,
  label: false,
  zIndex: DefaultZIndexes.area,
} as const satisfies Partial<Props>;

const defaultLegacyReferenceAreaThemeProps: ColorStyles2D = {
  fill: "#ccc",
  fillOpacity: 0.5,
  stroke: "none",
  strokeWidth: 1,
};

function ReferenceAreaImpl(props: Props): JSX.Element {
  // From here on, `fill` is the base color
  const colorProps: StringFillProps = merge(omit(props, "fill"), {
    get fill() {
      return splitFill(props.fill).color;
    },
  });
  const themeProps = useBackwardsCompatibleTheme<StringFillProps>(
    (theme) => withFillColor(theme.reference),
    () => colorProps,
    defaultLegacyReferenceAreaThemeProps,
  );
  const resolvedProps = createMemo(() =>
    resolveDefaultProps(themeProps(), referenceAreaDefaultProps),
  );
  // Without a fill of its own, the area paints with the fill object of the theme, if there is one
  const themeFillObject = useThemeFillObject((theme) => theme.reference);

  const clipPathId = useClipPathId();
  const isPanorama = useIsPanorama();
  const xAxisScale = useAppSelector((s) =>
    selectAxisScale(s, "xAxis", resolvedProps().xAxisId, isPanorama),
  );
  const yAxisScale = useAppSelector((s) =>
    selectAxisScale(s, "yAxis", resolvedProps().yAxisId, isPanorama),
  );

  const rect = createMemo<RectanglePosition | null>(
    () => {
      const { x1, x2, y1, y2, shape, ifOverflow } = resolvedProps();
      const xs = xAxisScale();
      const ys = yAxisScale();
      if (xs == null || ys == null) {
        return null;
      }
      const hasX1 = isNumOrStr(x1);
      const hasX2 = isNumOrStr(x2);
      const hasY1 = isNumOrStr(y1);
      const hasY2 = isNumOrStr(y2);
      if (!hasX1 && !hasX2 && !hasY1 && !hasY2 && shape == null) {
        return null;
      }
      return getRect(hasX1, hasX2, hasY1, hasY2, xs, ys, { x1, x2, y1, y2, ifOverflow });
    },
    { equals: shallowEqual },
  );

  const background = useFillPaint(
    () => props.fill ?? themeFillObject(),
    () => resolvedProps().fill,
    "recharts-reference-area-fill",
    () => {
      const box = rect();
      // the definition paints this one rectangle
      return box == null ? undefined : { width: Math.abs(box.width), height: Math.abs(box.height) };
    },
  );

  // Reads all the reactive props in one tracking scope, so the Show callback has no untracked reads.
  const rectProps = createMemo<RectangleProps | null>(() => {
    const box = rect();
    const area = resolvedProps();
    if (box == null && (area.shape == null || xAxisScale() == null || yAxisScale() == null)) {
      return null;
    }
    const ownProps = omit(area, "children", "label", "shape");
    const clipPath = area.ifOverflow === "hidden" ? `url(#${clipPathId})` : undefined;
    return {
      clipPath,
      ...svgPropertiesAndEventsKeepCase({ ...ownProps }),
      fill: background.paint(),
      ...box,
    };
  });

  return (
    <Show when={rectProps()}>
      {(p) => (
        <ZIndexLayer zIndex={resolvedProps().zIndex}>
          <Layer class={["recharts-reference-area", props.class]}>
            <Show when={background.hasDefinition()}>
              <defs>{background.renderDefinition()}</defs>
            </Show>
            {renderRect(props.shape, p())}
            <Show when={rect()}>
              {(box) => (
                <CartesianLabelContextProvider
                  x={box().x}
                  y={box().y}
                  width={box().width}
                  height={box().height}
                  upperWidth={box().width}
                  lowerWidth={box().width}
                >
                  <CartesianLabelFromLabelProp label={resolvedProps().label} />
                  {props.children}
                </CartesianLabelContextProvider>
              )}
            </Show>
          </Layer>
        </ZIndexLayer>
      )}
    </Show>
  );
}

/**
 * Draws a rectangular area on the chart spanning a data-coordinate range (the
 * cartesian-aware version of {@link Rectangle}).
 */
export function ReferenceArea<
  XValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
  YValueType extends ReferenceCoordinateValue = ReferenceCoordinateValue,
>(props: Props<XValueType, YValueType>): JSX.Element {
  const resolvedProps = resolveDefaultProps<Props, typeof referenceAreaDefaultProps>(
    props,
    referenceAreaDefaultProps,
  );
  const id = useUniqueId("recharts-reference-area");
  return (
    <>
      <ReportReferenceArea
        id={id}
        yAxisId={resolvedProps.yAxisId}
        xAxisId={resolvedProps.xAxisId}
        ifOverflow={resolvedProps.ifOverflow}
        x1={resolvedProps.x1}
        x2={resolvedProps.x2}
        y1={resolvedProps.y1}
        y2={resolvedProps.y2}
      />
      <ReferenceAreaImpl {...props} />
    </>
  );
}

ReferenceArea.displayName = "ReferenceArea";
