import type { Accessor } from "solid-js";
import { useAppSelector } from "../state/hooks";
import {
  type GraphicalItemDataKeySource,
  selectEffectiveDataKey,
} from "../state/selectors/effectiveDataKeySelectors";
import type { DataKey } from "./types";

/**
 * The effective dataKey of a graphical item:
 * its own dataKey if it has one, otherwise the dataKey of its value axis.
 *
 * Yields the item's own dataKey when used outside a chart context.
 *
 * @param item reactive source (props, or an object with getters) of the dataKey and axis IDs
 * of the graphical item, with defaults already applied
 * @returns accessor; undefined if neither the item nor its value axis define a dataKey
 */
export function useEffectiveDataKey(
  item: GraphicalItemDataKeySource,
): Accessor<DataKey<unknown> | undefined> {
  const effective = useAppSelector((state) => selectEffectiveDataKey(state, item));
  return () => effective() ?? item.dataKey;
}
