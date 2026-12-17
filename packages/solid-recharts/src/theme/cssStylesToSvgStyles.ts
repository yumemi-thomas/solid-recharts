// Ported from recharts 3.11.3 src/theme/cssStylesToSvgStyles.ts.
import type { JSX } from "@solidjs/web";

/**
 * in RechartsTheme we apply the same styles to both SVG elements and HTML elements.
 * Which are mostly compatible except when they are not and this function is fixing these problems.
 * @param style
 */
export function cssStylesToSvgStyles(style: JSX.CSSProperties): JSX.CSSProperties {
  if (style.fill != null || style.color == null) {
    return style;
  }

  return {
    ...style,
    fill: style.color,
  };
}
