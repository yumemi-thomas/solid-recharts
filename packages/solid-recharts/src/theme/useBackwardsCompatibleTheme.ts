// Ported from recharts 3.11.3 src/theme/useBackwardsCompatibleTheme.ts.
import { type Accessor, createMemo } from "solid-js";
import { resolvePartialDefaultProps } from "../util/resolveDefaultProps";
import type { RechartsTheme } from "./RechartsTheme";
import { useRechartsTheme } from "./RechartsThemeContext";

/**
 * Backwards compatible hook for theming.
 *
 * - Without a theme (no provider, or a null/undefined value), `legacyDefaults` act as defaults.
 *   This is the 2.x path: each component sets its own defaults.
 * - If the selector returns a theme slice, it acts as defaults, and the legacy defaults don't apply.
 * - If the theme has no matching slice, the explicit props are returned without any defaults.
 *   This allows an empty theme to leave unspecified styles unstyled while preserving user props.
 *
 * The returned accessor yields a live view of the explicit props, so pass `() => props`, not a copy:
 * reading one prop of the view subscribes to that prop only, and never evaluates `children`.
 *
 * @param themeSelector selects the subset of theme which this component is interested in;
 * tracked, and not called if there is no theme
 * @param getExplicitProps getter of the props as provided by the user
 * @param legacyDefaults defaults without a theme
 *
 * @deprecated this hook only exists for backwards compatibility and we will remove it in 4.x. Use {@link useRechartsTheme} instead.
 * @experimental
 */
export function useBackwardsCompatibleTheme<Props extends object>(
  themeSelector: (theme: RechartsTheme) => Partial<Props> | undefined,
  getExplicitProps: Accessor<Props>,
  legacyDefaults: Partial<Props> | undefined,
): Accessor<Props> {
  const theme = useRechartsTheme();
  return createMemo(() => {
    const activeTheme = theme();
    const defaults = activeTheme == null ? legacyDefaults : themeSelector(activeTheme);
    const explicitProps = getExplicitProps();
    return defaults == null ? explicitProps : resolvePartialDefaultProps(explicitProps, defaults);
  });
}
