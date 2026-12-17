// Not a recharts file: the per-item "is this the active item" lookup of a series with an active shape.
import { createProjection } from "solid-js";

/**
 * A record where only the selected key is `true`, so each item reads its own key and a change of the
 * selection updates the previous and the next item only.
 *
 * Written as a draft: a projection that returns a new object reconciles it against every key a reader
 * has read, which costs O(items) on every hover move; writing the two keys that change costs O(1).
 */
export function createSelection(
  selectedKey: () => string | null | undefined,
): Readonly<Record<string, boolean>> {
  let previous: string | undefined;
  return createProjection<Record<string, boolean>>((draft) => {
    const key = selectedKey() ?? undefined;
    if (previous !== undefined && previous !== key) {
      delete draft[previous];
    }
    previous = key;
    if (key !== undefined) {
      draft[key] = true;
    }
  }, {});
}
