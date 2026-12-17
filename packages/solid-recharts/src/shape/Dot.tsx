import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { adaptEventHandlers } from "../util/adaptEventHandlers";
import { svgPropertiesNoEvents } from "../util/svgPropertiesNoEvents";
import { Show, omit, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsFill } from "../fill/RechartsFill";
import { getShapeBounds, useShapeFill } from "../fill/fillDefinitions";
import { isNumber } from "../util/DataUtils";
import type { AttributesWithProps } from "../util/types";

interface DotOwnProps {
  /**
   * The fill of the dot. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * Set the `color` of the fill object: there is no theme color to fall back to.
   *
   * @since 3.11
   * @example <Dot fill={{ color: "blue", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  /** The x-coordinate of center, in pixels. */
  cx?: number;
  /** The y-coordinate of center, in pixels. */
  cy?: number;
  /** The radius of the dot. */
  r?: number | string;
  clipDot?: boolean;
  /** Maps to recharts' `className` (a plain string); the array `class` form below merges it. */
  class?: string;
}

// Props parity with recharts DotProps; `class` is the only framework-idiomatic deviation
// (recharts' public prop is `className: string`). We Omit the wide SVG `class` so our
// `class` stays `string`, matching recharts and keeping the native array `class` form typed.
type DotSvgProps = Omit<
  CamelSvgProps<JSX.CircleSVGAttributes<SVGCircleElement>>,
  "cx" | "cy" | "r" | "class" | "fill"
>;

export type DotProps = AttributesWithProps<
  DotSvgProps,
  Omit<DotSvgProps, `on${string}`> & DotOwnProps
> &
  DotOwnProps;

/** True if a Dot with these props draws its circle: its center and radius are numbers (recharts Dot.tsx). */
export const isDotDrawn = (dot: Pick<DotProps, "cx" | "cy" | "r">): boolean =>
  isNumber(dot.cx) && isNumber(dot.cy) && isNumber(dot.r);

/** The fill of a Dot, and the circle it draws. */
const createDot = (props: DotProps) => {
  const rest = omit(props, "class", "cx", "cy", "r", "clipDot");

  const fill = useShapeFill(
    () => props.fill,
    () => getShapeBounds(2 * Number(props.r), 2 * Number(props.r)),
  );

  // Handlers get the `fill` that the dot paints with, never a fill object.
  const handlerProps = (): object =>
    typeof props.fill === "object" ? { ...props, fill: fill.paint() } : props;

  const Circle = (): JSX.Element => (
    <circle
      {...svgPropertiesNoEvents({ ...rest, fill: fill.paint() })}
      {...(adaptEventHandlers(handlerProps()) ?? {})}
      class={["recharts-dot", props.class]}
      cx={props.cx}
      cy={props.cy}
      r={props.r}
    />
  );

  return { fill, Circle };
};

/**
 * Renders a dot. Accepts X/Y coordinates in pixels; for data-positioned dots use ReferenceDot.
 * Event handlers are called with the props of the dot, then the event.
 */
export const Dot = (props: DotProps) => {
  const dot = createDot(props);
  return (
    <>
      {dot.fill.renderDefinition()}
      <Show when={isDotDrawn(props)}>
        <dot.Circle />
      </Show>
    </>
  );
};

/**
 * A Dot that the caller has checked with `isDotDrawn`. It draws the same elements as `Dot`, fixed when it
 * mounts: the circle, after the `<defs>` of its fill if the fill is a fill object then. The caller mounts a
 * new one when the fill changes between a color and a fill object. A list of them is a list of elements,
 * which the parent inserts without tracking each item.
 */
export const DrawnDot = (props: DotProps) => {
  const dot = createDot(props);
  const definition = untrack(dot.fill.hasDefinition) ? <dot.fill.Definition /> : undefined;
  return (
    <>
      {definition}
      <dot.Circle />
    </>
  );
};
