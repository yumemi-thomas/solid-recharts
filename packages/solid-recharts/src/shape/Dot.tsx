import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { svgPropertiesAndEvents } from "../util/svgPropertiesAndEvents";
import { Show, omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsFill } from "../fill/RechartsFill";
import { getShapeBounds, useShapeFill } from "../fill/fillDefinitions";
import { isNumber } from "../util/DataUtils";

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
export type DotProps = Omit<
  CamelSvgProps<JSX.CircleSVGAttributes<SVGCircleElement>>,
  "cx" | "cy" | "r" | "class" | "fill"
> &
  DotOwnProps;

/**
 * Renders a dot. Accepts X/Y coordinates in pixels; for data-positioned dots use ReferenceDot.
 *
 * Solid handles event props (onClick, ...) via delegation, so they never render as attributes —
 * recharts achieves the same via svgPropertiesNoEvents + adaptEventHandlers. clipDot is omitted
 * because it is not a valid SVG attribute.
 */
export const Dot = (props: DotProps) => {
  const rest = omit(props, "class", "cx", "cy", "r", "clipDot");

  const fill = useShapeFill(
    () => props.fill,
    () => getShapeBounds(2 * Number(props.r), 2 * Number(props.r)),
  );

  return (
    <>
      {fill.renderDefinition()}
      <Show when={isNumber(props.cx) && isNumber(props.cy) && isNumber(props.r)}>
        <circle
          {...svgPropertiesAndEvents({ ...rest, fill: fill.paint() })}
          class={["recharts-dot", props.class]}
          cx={props.cx}
          cy={props.cy}
          r={props.r}
        />
      </Show>
    </>
  );
};
