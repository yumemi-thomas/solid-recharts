// Ported from recharts 3.11.3 src/theme/RechartsThemeContext.ts.
// Deviation: a Solid context value is read once at provide time, so the context carries an
// accessor, and `useRechartsTheme` returns it: charts follow a theme that changes at runtime.
import { type Accessor, createContext, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsTheme } from "./RechartsTheme";

const noTheme: Accessor<RechartsTheme | undefined> = () => undefined;

const RechartsThemeContext = createContext<Accessor<RechartsTheme | undefined>>(noTheme);

/**
 * Applies the provided theme to all charts in the children tree.
 * An undefined `value` means no theme, also inside another provider.
 *
 * @see {@link https://recharts.github.io/en-US/guide/theming/ Theming guide}
 *
 * @since 3.11
 * @public
 */
export const RechartsThemeProvider = (props: {
  value: RechartsTheme | undefined;
  children?: JSX.Element;
}): JSX.Element => {
  const getTheme = (): RechartsTheme | undefined => props.value;
  return <RechartsThemeContext value={getTheme}>{props.children}</RechartsThemeContext>;
};

/**
 * Reads the currently active theme in the children tree.
 * The accessor yields the theme as-is, without modifications and without defaults.
 *
 * It yields undefined outside of a theme provider, or if no theme is set.
 *
 * @see {@link https://recharts.github.io/en-US/guide/theming/ Theming guide}
 *
 * @since 3.11
 * @public
 */
export const useRechartsTheme = (): Accessor<RechartsTheme | undefined> =>
  useContext(RechartsThemeContext);
