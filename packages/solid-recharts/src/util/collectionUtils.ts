// Replaces es-toolkit `compat/sortBy` / core `uniqBy` / `range` — faithful ports of
// the es-toolkit implementations (MIT), adapted to this repo's type discipline.

/**
 * es-toolkit compat `getPriority` (src/compat/_internal/compareValues.ts): every real value
 * sorts before a symbol, then null, then undefined, then NaN — lodash's `sortBy` order.
 */
function getPriority(value: unknown): number {
  if (typeof value === "symbol") {
    return 1;
  }
  if (value === null) {
    return 2;
  }
  if (value === undefined) {
    return 3;
  }
  if (Number.isNaN(value)) {
    return 4;
  }
  return 0;
}

/** The relational `<` / `>` of two real (priority 0) criterion values. */
function compareRealValues(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  // Abstract relational comparison: strings compare as strings, anything else as numbers
  // (a pair that coerces to NaN is neither less nor greater, so it ties).
  const pa = toPrimitive(a);
  const pb = toPrimitive(b);
  if (typeof pa === "string" && typeof pb === "string") {
    return pa < pb ? -1 : pa > pb ? 1 : 0;
  }
  const na = Number(pa);
  const nb = Number(pb);
  return na < nb ? -1 : na > nb ? 1 : 0;
}

function toPrimitive(value: unknown): string | number | bigint | boolean {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  // `ToPrimitive(value, "number")`: an object's `valueOf` (a Date's time), else its string form.
  const primitive: unknown = value instanceof Object ? value.valueOf() : value;
  if (typeof primitive === "number" || typeof primitive === "string") {
    return primitive;
  }
  return String(value);
}

/** es-toolkit compat `compareValues`, ascending. */
function compareValues(a: unknown, b: unknown): number {
  if (a === b) {
    return 0;
  }
  const aPriority = getPriority(a);
  const bPriority = getPriority(b);
  if (aPriority === 0 && bPriority === 0) {
    return compareRealValues(a, b);
  }
  return aPriority - bPriority;
}

/**
 * Sorts by the given criteria (object keys or mapper functions), ascending, with es-toolkit
 * `compat/sortBy` semantics (the one recharts imports): a nullish item has an `undefined`
 * criterion. Stable: ties keep their original order (native sort is stable per ES2019).
 */
export function sortBy<T>(
  arr: readonly T[],
  criteria: ReadonlyArray<((item: T) => unknown) | keyof NonNullable<T>>,
): T[] {
  const mapped = arr.map((item) => ({
    item,
    keys: criteria.map((c) => {
      if (item == null) {
        return undefined;
      }
      return typeof c === "function" ? c(item) : item[c];
    }),
  }));
  mapped.sort((a, b) => {
    for (let i = 0; i < a.keys.length; i++) {
      const order = compareValues(a.keys[i], b.keys[i]);
      if (order !== 0) {
        return order;
      }
    }
    return 0;
  });
  return mapped.map((m) => m.item);
}

/**
 * Unique elements by mapped key; the FIRST occurrence of each key is kept.
 * Keys compare by Map semantics (SameValueZero).
 */
export function uniqBy<T, U>(
  arr: readonly T[],
  mapper: (item: T, index: number, array: readonly T[]) => U,
): T[] {
  const map = new Map<U, T>();
  let index = 0;
  for (const item of arr) {
    const key = mapper(item, index, arr);
    if (!map.has(key)) {
      map.set(key, item);
    }
    index++;
  }
  return Array.from(map.values());
}

/** Integers from `start` (inclusive) to `end` (exclusive), step 1. */
export function range(start: number, end?: number, step = 1): number[] {
  if (end == null) {
    end = start;
    start = 0;
  }
  if (!Number.isInteger(step) || step === 0) {
    throw new Error("The step value must be a non-zero integer.");
  }
  const length = Math.max(Math.ceil((end - start) / step), 0);
  const result: number[] = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    result[i] = start + i * step;
  }
  return result;
}
