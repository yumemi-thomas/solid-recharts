// What the mounted components of a chart register in its store.
//
// recharts registers a component's settings from a layout effect: it dispatches `add` once the
// component is mounted, `replace` each time its props make a new settings object, and `remove` when it
// unmounts (vendor/recharts-reference/src/state/SetGraphicalItem.ts:14-47, SetLegendPayload.ts:8-34,
// SetTooltipEntrySettings.tsx, ReportChartProps.tsx, …). Ported the same way, the store caught up with
// the props one flush late: a computation that read both ran once with the new props beside the old
// settings (EFFECT_RELAY_TEAR), and a selector could run a new `dataKey` over the old `data`.
//
// So a slice holds the components' settings as accessors, not as copies. A component registers its
// accessor once, when it is mounted (the effect phase after its first render, where recharts' layout
// effect runs), and it leaves the registry when it unmounts (the effect's cleanup, as recharts'
// cleanup dispatches `remove`). Neither is a copy of a value: what is added is the accessor itself. A
// change of its settings writes nothing: the slice derives its state from the accessors, so a reader
// gets the new settings in the same flush as the props they come from. The order of the registry is the order of the components
// in the tree (the order in which they were set up), as recharts' order of `add` actions for siblings;
// a component that mounts again comes last, as its new `add` does, and a component keeps its place
// when its settings change, as `replace` keeps it.
//
// A slice keeps an imperative action (`add`, `replace`, `remove`) only where a spec ported from
// recharts' reducer specs builds a state by hand with it: it registers a constant.
import { createEffect, createMemo, createSignal, markRaw, untrack, type Accessor } from "solid-js";

export interface Registry<T> {
  /** The registered values, in registration order: a new array only when one of them changes. */
  readonly values: Accessor<ReadonlyArray<T>>;
  /**
   * Registers `read()` for as long as the calling component is mounted, from the end of its first
   * render. `undefined` registers nothing for now. Call it during the component's setup.
   */
  readonly register: (read: () => T | undefined) => void;
  /** Registers a constant (an imperative `add` action). */
  readonly add: (value: T) => void;
  /** Replaces the constant registered with the key of `prev` (an imperative `replace` action). */
  readonly replace: (prev: T, next: T) => void;
  /** Removes what is registered with the key of `value` (an imperative `remove` action). */
  readonly remove: (value: T) => void;
}

export interface RegistryOptions<T> {
  /** The identity of a value, for the imperative `replace` and `remove`: the value itself by default. */
  keyOf?: (value: T) => unknown;
  /** Applied once to each value registered: how the slice stores it (opaque data arrays, …). */
  normalize?: (value: T) => T;
  /** Constants registered from the start (a preloaded state). */
  initial?: ReadonlyArray<T>;
}

function sameItems<T>(a: ReadonlyArray<T>, b: ReadonlyArray<T>): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

interface Entry<T> {
  /** When the entry was made: its place in the registry. */
  readonly order: number;
  readonly read: Accessor<T | undefined>;
}

export function createRegistry<T>(options: RegistryOptions<T> = {}): Registry<T> {
  const keyOf = options.keyOf ?? ((value: T): unknown => value);
  const normalize = options.normalize ?? ((value: T): T => value);
  let nextOrder = 0;
  const constant = (value: T): Entry<T> => {
    const stored = normalize(value);
    return { order: nextOrder++, read: () => stored };
  };
  const [entries, setEntries] = createSignal<ReadonlyArray<Entry<T>>>(
    (options.initial ?? []).map(constant),
  );
  const values = createMemo(
    (): ReadonlyArray<T> =>
      entries()
        .map((entry) => entry.read())
        .filter((value): value is T => value !== undefined),
    { equals: sameItems },
  );
  const hasKey = (entry: Entry<T>, key: unknown): boolean => {
    const value = untrack(entry.read);
    return value !== undefined && keyOf(value) === key;
  };

  return {
    values,
    register(read) {
      const registered = createMemo(() => {
        const next = read();
        return next === undefined ? undefined : normalize(next);
      });
      const entry: Entry<T> = { order: nextOrder++, read: registered };
      // Mounted: the effect tracks nothing, so it runs once, after the first render, and its cleanup
      // runs on unmount.
      createEffect(
        () => undefined,
        () => {
          // An entry takes its place by when it was made, not by when it was mounted: the mounts of
          // one flush settle in an order of their own, and the setup order is the order of the
          // components in the tree.
          setEntries((list) => [...list, entry].sort((a, b) => a.order - b.order));
          return () => {
            setEntries((list) => list.filter((other) => other !== entry));
          };
        },
      );
    },
    add(value) {
      setEntries((list) => [...list, constant(value)]);
    },
    replace(prev, next) {
      setEntries((list) => {
        const index = list.findIndex((entry) => hasKey(entry, keyOf(prev)));
        if (index < 0) {
          return list;
        }
        const stored = normalize(next);
        return list.map((entry, i) =>
          i === index ? { order: entry.order, read: () => stored } : entry,
        );
      });
    },
    remove(value) {
      setEntries((list) => list.filter((entry) => !hasKey(entry, keyOf(value))));
    },
  };
}

/**
 * The derive step of a slice that follows one registered setting (the props of the chart root, of a
 * Brush, of a Tooltip, …): calls `apply` with the draft and the value, each time a new one is
 * registered. When several components register one, the one that changed last wins, as the last
 * dispatch of recharts' effects. When none is left, `reset` runs if there is one (the cleanup of
 * recharts' effect); without it the state keeps the last value applied, as the store keeps the last
 * value dispatched.
 */
export function followRegistry<S, T>(
  registry: Registry<T>,
  apply: (draft: S, value: T) => void,
  reset?: (draft: S) => void,
): (draft: S) => void {
  let seen: ReadonlyArray<T> = [];
  return (draft) => {
    const values = registry.values();
    if (values === seen) {
      return;
    }
    const previous = seen;
    seen = values;
    const changed = values.filter((value) => !previous.includes(value));
    const last = changed.at(-1);
    if (last !== undefined) {
      apply(draft, last);
    } else if (values.length === 0 && previous.length > 0) {
      reset?.(draft);
    }
  };
}

/**
 * Keeps `map` to one record per registered value, by id: the derive step of a slice that stores its
 * registered settings as a map (the axes). A record is the registered value, stored raw, until the
 * slice writes another record for that id (an axis's measured size); a new value from the registry
 * replaces it again, as recharts' `replaceYAxis` replaces the measured record. With two values of one
 * id, the one registered last wins, as its `add` did. `sources` remembers the value each record was
 * made from.
 */
export function syncById<A extends { id: string | number }>(
  map: Record<string | number, A>,
  registered: ReadonlyArray<A>,
  sources: Map<string | number, A>,
): void {
  const byId = new Map<string | number, A>();
  for (const value of registered) {
    byId.set(value.id, value);
  }
  for (const [id, value] of byId) {
    if (sources.get(id) !== value) {
      sources.set(id, value);
      map[id] = markRaw(value);
    }
  }
  for (const id of [...sources.keys()]) {
    if (!byId.has(id)) {
      sources.delete(id);
      delete map[id];
    }
  }
}
