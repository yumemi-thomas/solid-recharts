// Ported from recharts 3.11.3 src/theme/pageBackground.ts.
import type { RechartsTheme } from "./RechartsTheme";

/**
 * Returns the color that Recharts uses to draw gaps and halos that look like cut-outs.
 *
 * An explicit `pageBackground` always wins.
 * Otherwise, if the theme paints `chart["background-color"]`, that color is what sits behind the chart, so it is used instead.
 * `pageBackground` never paints `chart["background-color"]`: Recharts only paints a background when asked to.
 *
 * @param theme the active theme
 * @returns the effective page background, or undefined if the theme sets neither
 */
export function getEffectivePageBackground(
  theme: Pick<RechartsTheme, "chart" | "pageBackground"> | undefined,
): string | undefined {
  if (theme == null) {
    return undefined;
  }
  if (theme.pageBackground != null) {
    return theme.pageBackground;
  }
  const chartBackgroundColor = theme.chart?.["background-color"];
  return typeof chartBackgroundColor === "string" ? chartBackgroundColor : undefined;
}
