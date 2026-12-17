// Reimplements react-redux's `shallowEqual` (react-redux/src/utils/shallowEqual.ts).
// The reference test imports `shallowEqual` from 'react-redux'; this project has no
// react-redux, so we provide a local equivalent: Object.is reference/NaN handling,
// then own-enumerable-key comparison in both directions with Object.is per key.

function is(x: unknown, y: unknown): boolean {
  if (x === y) {
    return x !== 0 || y !== 0 || 1 / x === 1 / y;
  }
  return x !== x && y !== y;
}

export function shallowEqual(objA: unknown, objB: unknown): boolean {
  if (is(objA, objB)) {
    return true;
  }

  if (typeof objA !== "object" || objA === null || typeof objB !== "object" || objB === null) {
    return false;
  }

  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);

  if (keysA.length !== keysB.length) {
    return false;
  }

  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key === undefined) {
      continue;
    }
    if (
      !Object.prototype.hasOwnProperty.call(objB, key) ||
      !is(Reflect.get(objA, key), Reflect.get(objB, key))
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Not in react-redux: two arrays of the same length whose items are shallowly equal, for a memo whose value is
 * a new array (of ticks, say) each time it is computed.
 */
export function shallowEqualItems(a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (!shallowEqual(a[i], b[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Not in react-redux: `next`, where each item `equal` to the one at the same position in `previous` is replaced by
 * that previous item (and `previous` itself when every item is), so that a `<For>` over a list rebuilt on each change
 * updates only the items that changed.
 */
export function reuseEqualItems<Item>(
  previous: ReadonlyArray<Item> | undefined,
  next: ReadonlyArray<Item>,
  equal: (a: Item, b: Item) => boolean,
): ReadonlyArray<Item> {
  if (previous == null) {
    return next;
  }
  let changed = previous.length !== next.length;
  const result = next.map((item, i) => {
    const before = previous[i];
    if (i < previous.length && before !== undefined && equal(before, item)) {
      return before;
    }
    changed = true;
    return item;
  });
  return changed ? result : previous;
}
