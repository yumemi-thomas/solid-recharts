// Ported from recharts 3.11.3 src/util/types.ts `adaptEventsOfChild`.
// Deviation: the data and index are getters, because a row stays mounted while its data changes.
import { isEventKey } from "./excludeEventProps";

type ChildEventHandler = (data: unknown, index: number, event: Event) => void;

function isChildEventHandler(value: unknown): value is ChildEventHandler {
  return typeof value === "function";
}

/** These are callbacks of the Recharts animation, not DOM events. */
const animationCallbacks: ReadonlySet<string> = new Set(["onAnimationStart", "onAnimationEnd"]);

/**
 * Wraps the event handlers of a graphical item so that one of its shapes calls them
 * with `(data, index, event)`. Tracks which handlers are set; the handlers, the data, and the index
 * are read when the event fires.
 *
 * @param props reactive props of the graphical item
 * @param getData getter of the data that the shape renders
 * @param getIndex getter of the data index of the shape
 * @param skippedKeys handlers that the graphical item wires on its own
 */
export function adaptEventsOfChild(
  props: object,
  getData: () => unknown,
  getIndex: () => number,
  skippedKeys: ReadonlyArray<string>,
): Record<string, (event: Event) => void> {
  const result: Record<string, (event: Event) => void> = {};
  for (const key of Object.keys(props)) {
    if (!isEventKey(key) || animationCallbacks.has(key) || skippedKeys.includes(key)) {
      continue;
    }
    if (typeof Reflect.get(props, key) === "function") {
      result[key] = (event) => {
        const handler: unknown = Reflect.get(props, key);
        if (isChildEventHandler(handler)) {
          handler(getData(), getIndex(), event);
        }
      };
    }
  }
  return result;
}
