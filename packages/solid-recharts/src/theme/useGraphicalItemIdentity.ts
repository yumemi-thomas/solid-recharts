// Ported from recharts 3.11.3 src/theme/useGraphicalItemIdentity.ts.
import type { Accessor } from "solid-js";
import { useAppSelector } from "../state/hooks";
import { selectAllEffectiveGraphicalItemDataKeys } from "../state/selectors/effectiveDataKeySelectors";
import type { DataKey } from "../util/types";
import { graphicalItemIdentity } from "./graphicalItemIdentity";
import type { GraphicalItemStyle, RechartsTheme } from "./RechartsTheme";
import { useRechartsTheme } from "./RechartsThemeContext";
import { hasOwnColors, withoutColors } from "./dataEntryStyles";
import { type ColorGraphicalItemStyle, getThemeFillObject, withFillColor } from "./themeFill";
import type { RechartsFill } from "../fill/RechartsFill";

export type GraphicalItemThemeSelector = (
  theme: RechartsTheme,
) => ColorGraphicalItemStyle | undefined;

const NO_DATA_KEYS: ReadonlyArray<DataKey<unknown>> = [];

/**
 * Creates a selector of the theme entry of a graphical item, using all dataKeys registered in the current chart.
 * @param getDataKey effective dataKey of the graphical item, see {@link useEffectiveDataKey}
 */
function useGraphicalItemThemeEntry(
  getDataKey: Accessor<DataKey<unknown> | undefined>,
): (theme: RechartsTheme) => GraphicalItemStyle | undefined {
  const activeTheme = useRechartsTheme();
  const graphicalItemDataKeys = useAppSelector((state) =>
    activeTheme() == null ? NO_DATA_KEYS : selectAllEffectiveGraphicalItemDataKeys(state),
  );

  return (theme) => {
    const dataKey = getDataKey();
    if (dataKey == null) {
      return undefined;
    }
    return theme.graphicalItems[
      graphicalItemIdentity(
        { dataKey },
        graphicalItemDataKeys() ?? NO_DATA_KEYS,
        theme.graphicalItems.length,
      )
    ];
  };
}

/**
 * Creates a theme selector for a graphical item using all dataKeys registered in the current chart.
 * The selector is a stable function that reads reactive sources: call it in a tracking scope,
 * or pass it to `useBackwardsCompatibleTheme` and `useThemedActiveStyles`.
 *
 * Theme colors never mix with user-provided colors.
 * If the graphical item sets its own fill or stroke, the selector returns the theme entry without its fill and stroke.
 * The item keeps the rest of its theme entry, including the `active` and `label` styles.
 * The `active` styles keep their colors here, `useThemedActiveStyles` removes them.
 *
 * A fill object in the theme entry counts by its `color`. Graphical items that draw the fill object
 * read it with {@link useGraphicalItemThemeFill}.
 *
 * @param getDataKey effective dataKey of the graphical item, see {@link useEffectiveDataKey}
 * @param explicitProps reactive props as provided by the user, before merging with theme or defaults
 */
export function useGraphicalItemIdentity(
  getDataKey: Accessor<DataKey<unknown> | undefined>,
  explicitProps: object,
): GraphicalItemThemeSelector {
  const selectEntry = useGraphicalItemThemeEntry(getDataKey);
  return (theme) => {
    const entry = withFillColor(selectEntry(theme));
    return hasOwnColors(explicitProps) ? withoutColors(entry) : entry;
  };
}

/**
 * Yields the fill object of the theme entry of a graphical item, or undefined if the theme entry fills with a color.
 * A graphical item that sets its own fill or stroke gets undefined, the same as with {@link useGraphicalItemIdentity}.
 *
 * @param getDataKey effective dataKey of the graphical item, see {@link useEffectiveDataKey}
 * @param explicitProps reactive props as provided by the user, before merging with theme or defaults
 */
export function useGraphicalItemThemeFill(
  getDataKey: Accessor<DataKey<unknown> | undefined>,
  explicitProps: object,
): Accessor<RechartsFill | undefined> {
  const getTheme = useRechartsTheme();
  const selectEntry = useGraphicalItemThemeEntry(getDataKey);
  return () => {
    const theme = getTheme();
    if (theme == null || hasOwnColors(explicitProps)) {
      return undefined;
    }
    return getThemeFillObject(selectEntry(theme)?.fill);
  };
}
