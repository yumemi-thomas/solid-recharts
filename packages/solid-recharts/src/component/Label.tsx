// Ported from recharts 3.11.3 src/component/Label.tsx.
//
// Solid deviations:
//  - recharts resolves the label, its viewBox and its position in one render function; here each
//    step is a memo, so a label follows its props, its theme and its viewBox.
//  - `clsx` → `class` array / plain string.
//  - element `content` (React.cloneElement) DROPPED — Solid has no cloneElement;
//    the function-`content` render form and the value/children text form are kept.
//  - `labelRef` is a callback ref (recharts: a RefObject) receiving the rendered <text>.
//  - context value carries an `Accessor<TrapezoidViewBox>` (Solid context is fixed
//    at provide-time; the accessor keeps the box reactive).
import { shallowEqual } from "../util/ShallowEqual";
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createContext, createMemo, merge, omit, Show, untrack, useContext } from "solid-js";
import type { Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  isValidTextAnchor,
  type RenderableText,
  resolveBackgroundPadding,
  Text,
  type TextAnchor,
  type TextBackgroundProps,
  type TextHaloProps,
  type Props as TextProps,
  type TextVerticalAnchor,
} from "./Text";
import { isNullish, isNumber, isNumOrStr } from "../util/DataUtils";
import {
  CartesianViewBoxRequired,
  DataKey,
  PolarViewBoxRequired,
  TrapezoidViewBox,
  ViewBox,
} from "../util/types";
import { cartesianViewBoxToTrapezoid, useViewBox } from "../context/chartLayoutContext";
import { createSharedAppSelector } from "../state/hooks";
import { selectPolarViewBox } from "../state/selectors/polarAxisSelectors";
import { polarToCartesian } from "../util/PolarUtils";
import {
  type CartesianLabelPosition,
  getCartesianPosition,
} from "../cartesian/getCartesianPosition";
import { svgPropertiesAndEventsKeepCase } from "../util/svgPropertiesAndEvents";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";
import {
  getLabelBackgroundZIndex,
  LabelZIndexProvider,
  useLabelZIndex,
} from "../zIndex/labelBackgroundZIndex";
import { type RequiresDefaultProps, resolveDefaultProps } from "../util/resolveDefaultProps";
import { applyLabelTheme, useGlobalLabelTheme } from "../theme/labelTheme";

/** @inline */
export type LabelContentType = (props: Props) => RenderableText | JSX.Element;

type PolarLabelPosition = "insideStart" | "insideEnd" | "end";

/** @inline */
export type LabelPosition = CartesianLabelPosition | PolarLabelPosition;

/** @inline */
export type LabelFormatter = (label: RenderableText) => RenderableText;

interface LabelProps {
  /** The box of viewing area. Used for positioning; falls back to context. */
  viewBox?: ViewBox | TrapezoidViewBox;
  parentViewBox?: CartesianViewBoxRequired | PolarViewBoxRequired;
  /** Customize how content is serialized before rendering (returns renderable text). */
  formatter?: LabelFormatter;
  /** The label value; can also be set via children. */
  value?: RenderableText;
  /** The offset to the specified "position". @defaultValue 5 */
  offset?: number;
  /** The position of label relative to the view box. @defaultValue 'middle' */
  position?: LabelPosition;
  /** The label value; can also be set via the `value` prop. */
  children?: RenderableText;
  class?: string;
  /** A render function for custom label content (element form is N/A — no cloneElement). */
  content?: LabelContentType;
  /** @defaultValue false */
  textBreakAll?: boolean;
  /** Text rotation angle in degrees. @defaultValue 0 */
  angle?: number;
  index?: number;
  /** HTML id attribute. */
  id?: string;
  /**
   * LabelList passes 0, so its labels render in the layer of the list.
   * @defaultValue 2000
   */
  zIndex?: number;
  /**
   * Receives the rendered `<text>` element (the default text label only). Axes use it to
   * measure the label when they size themselves with `width="auto"` / `height="auto"`.
   */
  labelRef?: (element: SVGTextElement) => void;
  fill?: string;
  style?: JSX.CSSProperties;
  /**
   * Where the text starts along its curve, in the polar positions `insideStart`, `insideEnd` and `end`.
   */
  startOffset?: number | string;
  /**
   * Draws a background behind the label, for example to keep it readable on top of a filled shape.
   *
   * - `true` draws the background with the styles from the theme's `label.background`.
   *   If neither sets a `fill`, the fill is the `pageBackground` color from the theme, or white when no theme is set.
   * - An object accepts SVG `<rect>` attributes such as `fill`, `stroke` and `rx`, and a `padding`.
   *   It is merged over the theme styles key by key.
   * - `false` draws no background, even if the theme turns backgrounds on.
   * - `undefined` uses the theme's `label.background`, and draws no background without a theme.
   *
   * The background is sized from the rendered text and follows curved label paths.
   * It is not drawn for custom `content`.
   *
   * In a chart, the rectangle renders in a zIndex layer below the label,
   * so overlapping labels never cover each other's text.
   *
   * @since 3.11
   * @example <Label position="inside" background />
   * @example <Label position="inside" background={{ fill: '#fff', rx: 2, padding: 4 }} />
   */
  background?: boolean | TextBackgroundProps;
  /**
   * Draws an outline around the letters of the label, as a lighter alternative to `background`.
   *
   * - `true` draws the halo with default styles.
   *   The stroke is the `pageBackground` color from the theme, or white when no theme is set.
   * - An object accepts `stroke`, `strokeWidth`, `strokeOpacity` and `strokeLinejoin` to set them explicitly.
   * - `false` or `undefined` draws no halo.
   *
   * Unlike `background`, a halo needs no measurement, works during server-side rendering, and works for
   * labels that follow a curved path (`insideStart`, `insideEnd` and `end` in polar charts).
   *
   * @since 3.11
   * @example <Label position="inside" halo />
   * @example <Label position="inside" halo={{ stroke: '#fff', strokeWidth: 4 }} />
   */
  halo?: boolean | TextHaloProps;
}

export type Props = Omit<
  CamelSvgProps<JSX.TextSVGAttributes<SVGTextElement>>,
  "viewBox" | "class" | "children" | "fill" | "style"
> &
  LabelProps;

export type ImplicitLabelType =
  | boolean
  | string
  | number
  | LabelContentType
  // dataKey is only applicable when label is used implicitly from graphical element props
  | (Props & { dataKey?: DataKey<unknown> });

// ---- Cartesian label context ------------------------------------------------

const CartesianLabelContext = createContext<Accessor<TrapezoidViewBox> | null>(null);

export function CartesianLabelContextProvider(
  props: TrapezoidViewBox & { children: JSX.Element },
): JSX.Element {
  const viewBox = createMemo<TrapezoidViewBox>(
    () => ({
      x: props.x,
      y: props.y,
      upperWidth: props.upperWidth,
      lowerWidth: props.lowerWidth,
      width: props.width,
      height: props.height,
    }),
    { equals: shallowEqual },
  );
  return <CartesianLabelContext value={viewBox}>{props.children}</CartesianLabelContext>;
}

export function useCartesianLabelContext(): Accessor<TrapezoidViewBox | undefined> {
  const labelChildContext = useContext(CartesianLabelContext);
  const chartViewBox = useViewBox();
  return () => {
    const child = labelChildContext?.();
    if (child != null) {
      return child;
    }
    const cb = chartViewBox();
    return cb ? cartesianViewBoxToTrapezoid(cb) : undefined;
  };
}

// ---- Polar label context ----------------------------------------------------

const PolarLabelContext = createContext<Accessor<PolarViewBoxRequired> | null>(null);

export function PolarLabelContextProvider(
  props: PolarViewBoxRequired & { children: JSX.Element },
): JSX.Element {
  const viewBox = createMemo<PolarViewBoxRequired>(
    () => ({
      cx: props.cx,
      cy: props.cy,
      innerRadius: props.innerRadius,
      outerRadius: props.outerRadius,
      startAngle: props.startAngle,
      endAngle: props.endAngle,
      clockWise: props.clockWise,
    }),
    { equals: shallowEqual },
  );
  return <PolarLabelContext value={viewBox}>{props.children}</PolarLabelContext>;
}

// One memo per chart: every label (one per data point) reads the polar view box.
const useSharedPolarViewBox = createSharedAppSelector(selectPolarViewBox);

export function usePolarLabelContext(): Accessor<PolarViewBoxRequired | undefined> {
  const labelChildContext = useContext(PolarLabelContext);
  const chartPolarViewBox = useSharedPolarViewBox();
  return () => labelChildContext?.() ?? chartPolarViewBox();
}

/**
 * Returns true if the label renders in a polar view box, which decides how its `position` is interpreted.
 */
export const isPolarViewBox = (
  viewBox: ViewBox | TrapezoidViewBox | undefined,
): viewBox is PolarViewBoxRequired => viewBox != null && "cx" in viewBox && isNumber(viewBox.cx);

export type LabelPositionAttributes = {
  x: number;
  y: number;
  textAnchor: TextAnchor;
  verticalAnchor: TextVerticalAnchor;
  width?: number;
  height?: number;
};

/** Position attributes for a label placed against a polar viewBox. Ported from recharts. */
const getAttrsOfPolarLabel = (
  viewBox: PolarViewBoxRequired,
  offset: number,
  position: LabelPosition | undefined,
): LabelPositionAttributes => {
  const { cx, cy, innerRadius, outerRadius, startAngle, endAngle } = viewBox;
  const midAngle = (startAngle + endAngle) / 2;

  if (position === "outside") {
    const { x, y } = polarToCartesian(cx, cy, outerRadius + offset, midAngle);
    return { x, y, textAnchor: x >= cx ? "start" : "end", verticalAnchor: "middle" };
  }
  if (position === "center") {
    return { x: cx, y: cy, textAnchor: "middle", verticalAnchor: "middle" };
  }
  if (position === "centerTop") {
    return { x: cx, y: cy, textAnchor: "middle", verticalAnchor: "start" };
  }
  if (position === "centerBottom") {
    return { x: cx, y: cy, textAnchor: "middle", verticalAnchor: "end" };
  }
  const r = (innerRadius + outerRadius) / 2;
  const { x, y } = polarToCartesian(cx, cy, r, midAngle);
  return { x, y, textAnchor: "middle", verticalAnchor: "middle" };
};

// ---- helpers ----------------------------------------------------------------

const getLabel = (source: Props): RenderableText => {
  const label: RenderableText = isNullish(source.children) ? source.value : source.children;
  if (typeof source.formatter === "function") {
    return source.formatter(label);
  }
  return label;
};

export const isLabelContentAFunction = (content: unknown): content is LabelContentType =>
  content != null && typeof content === "function";

export const defaultLabelProps = {
  angle: 0,
  offset: 5,
  zIndex: DefaultZIndexes.label,
  position: "middle",
  textBreakAll: false,
} as const satisfies Partial<Props>;

const getDeltaAngle = (startAngle: number, endAngle: number): number => {
  const sign = Math.sign(endAngle - startAngle);
  const deltaAngle = Math.min(Math.abs(endAngle - startAngle), 360);
  return sign * deltaAngle;
};

const isRadialPosition = (position: LabelPosition): position is PolarLabelPosition =>
  position === "insideStart" || position === "insideEnd" || position === "end";

/** The path of a label that follows its sector, and the props that depend on it. */
const getRadialLabelPath = (
  props: Pick<Props, "background" | "startOffset"> & { offset: number },
  position: PolarLabelPosition,
  viewBox: PolarViewBoxRequired,
): { textPath: string; startOffset: number | string | undefined } => {
  const { background, offset, startOffset } = props;
  const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, clockWise } = viewBox;
  const radius = (innerRadius + outerRadius) / 2;
  const deltaAngle = getDeltaAngle(startAngle, endAngle);
  const sign = deltaAngle >= 0 ? 1 : -1;
  let labelAngle: number;
  let direction: boolean;

  switch (position) {
    case "insideStart":
      labelAngle = startAngle + sign * offset;
      direction = clockWise;
      break;
    case "insideEnd":
      labelAngle = endAngle - sign * offset;
      direction = !clockWise;
      break;
    default:
      labelAngle = endAngle + sign * offset;
      direction = clockWise;
      break;
  }

  direction = deltaAngle <= 0 ? direction : !direction;

  // The path starts earlier by the padding, so that the background is not cut at its start.
  const hasBackground = background != null && background !== false;
  const hasRelativeOffset = startOffset != null && !isNumber(startOffset);
  const pathPadding =
    hasBackground && !hasRelativeOffset
      ? resolveBackgroundPadding(typeof background === "object" ? background.padding : undefined).x
      : 0;
  const directionSign = direction ? 1 : -1;
  const paddingAngle = radius > 0 ? (pathPadding / radius) * (180 / Math.PI) : 0;
  const pathStartAngle = labelAngle - directionSign * paddingAngle;
  const startPoint = polarToCartesian(cx, cy, radius, pathStartAngle);
  const endPoint = polarToCartesian(cx, cy, radius, pathStartAngle + directionSign * 359);

  return {
    textPath: `M${startPoint.x},${startPoint.y}
    A${radius},${radius},0,1,${direction ? 0 : 1},
    ${endPoint.x},${endPoint.y}`,
    startOffset: isNumber(startOffset)
      ? startOffset + pathPadding
      : (startOffset ?? (pathPadding || undefined)),
  };
};

/** The props of a Label once its defaults apply. */
export type ResolvedLabelProps = RequiresDefaultProps<Props, typeof defaultLabelProps>;

/** Where a label sits against its viewBox, when it does not follow the curve of a sector. */
const getLabelPositionAttributes = (
  box: PolarViewBoxRequired | TrapezoidViewBox,
  label: Pick<ResolvedLabelProps, "position" | "offset" | "parentViewBox">,
): LabelPositionAttributes => {
  const { position, offset, parentViewBox } = label;
  if (isPolarViewBox(box)) {
    return getAttrsOfPolarLabel(box, offset, position);
  }
  const result = getCartesianPosition({
    viewBox: box,
    position,
    offset,
    parentViewBox: isPolarViewBox(parentViewBox) ? undefined : parentViewBox,
    clamp: true,
  });
  return {
    x: result.x,
    y: result.y,
    textAnchor: result.horizontalAnchor,
    verticalAnchor: result.verticalAnchor,
    ...(result.width !== undefined ? { width: result.width } : {}),
    ...(result.height !== undefined ? { height: result.height } : {}),
  };
};

/** True if the label draws its value or children, instead of custom `content`. */
const hasOwnText = (label: Props): boolean =>
  typeof label.content !== "function" && !(isNullish(label.value) && isNullish(label.children));

/** The SVG attributes and events of the label that its Text receives. */
const getLabelTextAttributes = (label: Props): Record<string, unknown> => {
  const svgProps = omit(
    label,
    "children",
    "content",
    "value",
    "class",
    "textAnchor",
    "startOffset",
  );
  return svgPropertiesAndEventsKeepCase({ ...svgProps });
};

const getExplicitTextAnchor = (label: Props): TextAnchor | undefined => {
  const textAnchor = label.textAnchor;
  return typeof textAnchor === "string" && isValidTextAnchor(textAnchor) ? textAnchor : undefined;
};

/**
 * The props that custom `content` receives: the computed x and y, so that custom labels can be
 * positioned the same way the built-in Text label is, then the props of the label, which win, and the
 * viewBox (recharts Label.tsx propsWithViewBox). Only x and y are forwarded (not the anchors): a custom
 * label that spreads its props into a nested Label would otherwise have that Label's own computed
 * anchors overridden by the inherited ones. https://github.com/recharts/recharts/issues/5067
 */
export const getLabelContentProps = (
  label: ResolvedLabelProps,
  box: PolarViewBoxRequired | TrapezoidViewBox,
): Props => {
  const attrs =
    isPolarViewBox(box) && isRadialPosition(label.position)
      ? undefined
      : getLabelPositionAttributes(box, label);
  const computedPosition = attrs == null ? {} : { x: attrs.x, y: attrs.y };
  const ownProps = omit(label, "content");
  return { ...computedPosition, ...ownProps, viewBox: box };
};

/**
 * The Text that a label draws for its value: the SVG attributes of the label, and the label of the
 * Text that take over from them. Undefined if the label draws custom `content` or no value.
 */
export type LabelText = { attributes: Record<string, unknown>; text: TextProps };

/**
 * The Text that `Label` draws with these label in this viewBox, built in one pass as recharts' Label
 * render builds it (Label.tsx:470-625, renderRadialLabel at 297). LabelList uses it to build the texts
 * of all its labels at once.
 */
export const getLabelText = (
  label: ResolvedLabelProps,
  box: PolarViewBoxRequired | TrapezoidViewBox,
): LabelText | undefined => {
  if (!hasOwnText(label)) {
    return undefined;
  }
  const attributes = getLabelTextAttributes(label);
  const children = getLabel(label);
  const position = label.position;
  if (isPolarViewBox(box) && isRadialPosition(position)) {
    const path = getRadialLabelPath(label, position, box);
    return {
      attributes,
      text: {
        dominantBaseline: "central",
        class: ["recharts-radial-bar-label", label.class],
        textAnchor: getExplicitTextAnchor(label),
        textPath: path.textPath,
        startOffset: path.startOffset,
        background: label.background,
        halo: label.halo,
        children,
      },
    };
  }
  const positionAttributes = getLabelPositionAttributes(box, label);
  return {
    attributes,
    text: {
      ...positionAttributes,
      ref: label.labelRef,
      class: label.class || "recharts-label",
      textAnchor: getExplicitTextAnchor(label) ?? positionAttributes.textAnchor,
      breakAll: label.textBreakAll,
      background: label.background,
      halo: label.halo,
      children,
    },
  };
};

/**
 * Renders a single label positioned in the cartesian coordinate system, using
 * the viewBox from props or the nearest CartesianLabelContext / chart viewBox.
 *
 * @consumes CartesianViewBoxContext
 * @consumes CartesianLabelContext
 */
export function Label(outerProps: Props): JSX.Element {
  const labelTheme = useGlobalLabelTheme();
  const props = createMemo(() => {
    const theme = labelTheme();
    if (theme == null) {
      return resolveDefaultProps(outerProps, defaultLabelProps);
    }
    const themedProps: Props = merge(outerProps, applyLabelTheme(theme, outerProps));
    return resolveDefaultProps(themedProps, defaultLabelProps);
  });
  const polarViewBox = usePolarLabelContext();
  const parentPolarViewBox = useContext(PolarLabelContext);
  const cartesianViewBox = useCartesianLabelContext();
  /*
   * Labels inside a LabelList render with zIndex 0, in the layer of the list,
   * so their backgrounds go below the zIndex of the list.
   */
  const enclosingLabelZIndex = useLabelZIndex();
  const labelZIndex = createMemo(() => {
    const zIndex = props().zIndex;
    return zIndex === 0 ? (enclosingLabelZIndex() ?? zIndex) : zIndex;
  });
  const backgroundZIndex = createMemo(() =>
    getLabelBackgroundZIndex(labelZIndex(), props().background),
  );

  const viewBox = createMemo<PolarViewBoxRequired | TrapezoidViewBox | undefined>(
    () => {
      const fromProps = props().viewBox;
      if (fromProps != null) {
        return isPolarViewBox(fromProps) ? fromProps : cartesianViewBoxToTrapezoid(fromProps);
      }
      /*
       * A centered label goes to the center of the plot area, unless the label is inside of an element
       * with its own polar viewBox (Pie, PolarRadiusAxis). https://github.com/recharts/recharts/issues/6030
       */
      return props().position === "center"
        ? (parentPolarViewBox?.() ?? cartesianViewBox())
        : (polarViewBox() ?? cartesianViewBox());
    },
    { equals: shallowEqual },
  );

  /** The viewBox and the radial position, if the label follows the curve of its sector. */
  const radial = createMemo(() => {
    const box = viewBox();
    const position = props().position;
    return isPolarViewBox(box) && isRadialPosition(position) ? { box, position } : undefined;
  });

  const positionAttrs = createMemo<LabelPositionAttributes | undefined>(() => {
    const box = viewBox();
    return box == null || radial() != null ? undefined : getLabelPositionAttributes(box, props());
  });

  /** True if Label draws its own text, instead of custom `content`. */
  const hasText = createMemo(() => viewBox() != null && hasOwnText(props()));
  const label = createMemo(() => (hasText() ? getLabel(props()) : undefined));
  const textProps = createMemo(() => getLabelTextAttributes(props()), { equals: shallowEqual });
  const explicitTextAnchor = (): TextAnchor | undefined => getExplicitTextAnchor(props());

  const positionedText = createMemo(() => (hasText() ? positionAttrs() : undefined));
  const radialText = createMemo(() => {
    const target = radial();
    return hasText() && target != null
      ? getRadialLabelPath(props(), target.position, target.box)
      : undefined;
  });

  /*
   * Custom content render-prop: its args are computed as DATA (the function + the props it
   * receives, see getLabelContentProps); the <Show> below invokes it inline so this memo never
   * returns JSX.
   */
  const customLabel = createMemo(() => {
    const box = viewBox();
    const content = props().content;
    if (box == null || typeof content !== "function") {
      return undefined;
    }
    return { content, args: getLabelContentProps(props(), box) };
  });

  return (
    <>
      <Show when={positionedText()}>
        {(position) => (
          <>
            <Show when={props().background}>
              <ZIndexLayer zIndex={backgroundZIndex()} />
            </Show>
            <ZIndexLayer zIndex={props().zIndex}>
              <LabelZIndexProvider value={labelZIndex}>
                <Text
                  {...textProps()}
                  {...position()}
                  ref={untrack(() => props().labelRef)}
                  class={props().class || "recharts-label"}
                  /*
                   * textAnchor is decided by default based on the `position`
                   * but we allow overriding via props for precise control.
                   */
                  textAnchor={explicitTextAnchor() ?? position().textAnchor}
                  breakAll={props().textBreakAll}
                  background={props().background}
                  halo={props().halo}
                >
                  {label()}
                </Text>
              </LabelZIndexProvider>
            </ZIndexLayer>
          </>
        )}
      </Show>
      <Show when={radialText()}>
        {(path) => (
          <Text
            {...textProps()}
            dominantBaseline="central"
            class={["recharts-radial-bar-label", props().class]}
            textAnchor={explicitTextAnchor()}
            textPath={path().textPath}
            startOffset={path().startOffset}
            background={props().background}
            halo={props().halo}
          >
            {label()}
          </Text>
        )}
      </Show>
      <Show when={customLabel()}>{(c) => <>{c().content(c().args)}</>}</Show>
    </>
  );
}

Label.displayName = "Label";

// ---- implicit label parsing -------------------------------------------------

/**
 * The props an implicit `label` gives its Label (recharts `parseLabel`, Label.tsx:629-665).
 * recharts renders every form as the same `<Label key="label-implicit">`, so React updates that
 * Label in place when the `label` prop changes; the port keeps one Label mounted and feeds it
 * these props, so its element keeps its place in its zIndex layer.
 */
function implicitLabelProps(
  label: ImplicitLabelType | undefined,
): (Props & { dataKey?: DataKey<unknown> }) | undefined {
  if (!label && label !== 0) {
    return undefined;
  }
  if (label === true) {
    return {};
  }
  if (isNumOrStr(label)) {
    return { value: label };
  }
  if (isLabelContentAFunction(label)) {
    return { content: label };
  }
  if (typeof label === "object") {
    return label;
  }
  return undefined;
}

/**
 * `getViewBox` is read by the Label, not here: otherwise a new viewBox would replace the Label
 * (and its DOM element) instead of moving it.
 */
function ImplicitLabel(props: {
  label: ImplicitLabelType | undefined;
  getViewBox: Accessor<TrapezoidViewBox | PolarViewBoxRequired | undefined>;
  labelRef?: (element: SVGTextElement) => void;
}): JSX.Element {
  const labelProps = createMemo(() => implicitLabelProps(props.label));
  return (
    <Show when={labelProps() != null}>
      <Label {...labelProps()} viewBox={props.getViewBox()} labelRef={props.labelRef} />
    </Show>
  );
}

/**
 * Renders a Label from the implicit `label` prop of a graphical/reference
 * element, reading the viewBox from the surrounding CartesianLabelContext.
 */
export function CartesianLabelFromLabelProp(props: {
  label: ImplicitLabelType | undefined;
  labelRef?: (element: SVGTextElement) => void;
}): JSX.Element {
  const viewBox = useCartesianLabelContext();
  return <ImplicitLabel label={props.label} getViewBox={viewBox} labelRef={props.labelRef} />;
}

/**
 * Renders a Label from the implicit `label` prop of a polar axis, reading the
 * viewBox from the surrounding PolarLabelContext (or the chart's polar viewBox).
 */
export function PolarLabelFromLabelProp(props: {
  label: ImplicitLabelType | undefined;
}): JSX.Element {
  const viewBox = usePolarLabelContext();
  return <ImplicitLabel label={props.label} getViewBox={viewBox} />;
}
