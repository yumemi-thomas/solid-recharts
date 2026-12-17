// Not a recharts port: the contract of src/state/registry.ts, which replaces recharts' register-from-a-
// layout-effect components (src/state/SetGraphicalItem.ts:14-47, SetLegendPayload.ts:8-34, …): a
// component's settings are in the registry from the end of its first render until it unmounts, in the
// order of the components in the tree, and a change of the settings is seen in the same flush as the
// props it comes from. The global diagnostics guard (test/setup.ts) fails any of these on a diagnostic.
import { describe, expect, it } from "vitest";
import {
  createEffect,
  createRoot,
  createSignal,
  flush,
  For,
  Show,
  untrack,
  type Accessor,
} from "solid-js";
import { render } from "@solidjs/testing-library";
import { createRegistry, followRegistry, syncById, type Registry } from "../../src/state/registry";

type Item = { id: string; n: number };

function Registered(props: { registry: Registry<Item>; id: string; n: Accessor<number> }): null {
  const registry = untrack(() => props.registry);
  registry.register(() => ({ id: props.id, n: props.n() }));
  return null;
}

const one = (): number => 1;

const ids = (registry: Registry<Item>): string[] => registry.values().map((item) => item.id);

describe("createRegistry", () => {
  it("holds the value of a component from the end of its first render, in the order of the tree", () => {
    const registry = createRoot(() => createRegistry<Item>({ keyOf: (item) => item.id }));
    const seenDuringRender: string[][] = [];
    const n = one;
    const Probe = (): null => {
      seenDuringRender.push(untrack(() => ids(registry)));
      return null;
    };
    render(() => (
      <>
        <Registered registry={registry} id="a" n={n} />
        <Registered registry={registry} id="b" n={n} />
        <Probe />
        <Registered registry={registry} id="c" n={n} />
      </>
    ));
    flush();

    expect(seenDuringRender).toEqual([[]]);
    expect(ids(registry)).toEqual(["a", "b", "c"]);
  });

  it("gives the new value in the flush of the change, with no write", () => {
    const registry = createRoot(() => createRegistry<Item>({ keyOf: (item) => item.id }));
    const [n, setN] = createSignal(1);
    const pairs: Array<readonly [number, number | undefined]> = [];
    render(() => {
      createEffect(
        () => [n(), registry.values()[0]?.n] as const,
        (pair) => {
          pairs.push(pair);
        },
      );
      return <Registered registry={registry} id="a" n={n} />;
    });
    flush();
    pairs.length = 0;

    setN(2);
    flush();

    expect(registry.values()).toEqual([{ id: "a", n: 2 }]);
    // A reader of both never sees the new prop beside the old value.
    expect(pairs.every(([prop, registered]) => prop === registered)).toBe(true);
  });

  it("keeps the other values, and the list, when nothing of theirs changed", () => {
    const registry = createRoot(() => createRegistry<Item>({ keyOf: (item) => item.id }));
    const [a, setA] = createSignal(1);
    const b = one;
    render(() => (
      <>
        <Registered registry={registry} id="a" n={a} />
        <Registered registry={registry} id="b" n={b} />
      </>
    ));
    flush();
    const before = registry.values();

    setA(1);
    flush();
    expect(registry.values()).toBe(before);

    setA(2);
    flush();
    const after = registry.values();
    expect(after).not.toBe(before);
    expect(after[1]).toBe(before[1]);
  });

  it("removes the value of a component that unmounts; one that mounts again comes last", () => {
    const registry = createRoot(() => createRegistry<Item>({ keyOf: (item) => item.id }));
    const n = one;
    const [showA, setShowA] = createSignal(true);
    render(() => (
      <>
        <Show when={showA()}>
          <Registered registry={registry} id="a" n={n} />
        </Show>
        <Registered registry={registry} id="b" n={n} />
      </>
    ));
    flush();
    expect(ids(registry)).toEqual(["a", "b"]);

    setShowA(false);
    flush();
    expect(ids(registry)).toEqual(["b"]);

    setShowA(true);
    flush();
    expect(ids(registry)).toEqual(["b", "a"]);
  });

  it("follows the rows of a <For> in their order, as they are added and removed", () => {
    const registry = createRoot(() => createRegistry<Item>({ keyOf: (item) => item.id }));
    const n = one;
    const [rows, setRows] = createSignal(["a", "b"]);
    render(() => (
      <For each={rows()}>{(id) => <Registered registry={registry} id={id} n={n} />}</For>
    ));
    flush();
    expect(ids(registry)).toEqual(["a", "b"]);

    setRows(["a", "b", "c"]);
    flush();
    expect(ids(registry)).toEqual(["a", "b", "c"]);

    setRows(["a", "c"]);
    flush();
    expect(ids(registry)).toEqual(["a", "c"]);
  });

  it("registers nothing while the accessor yields undefined", () => {
    const registry = createRoot(() => createRegistry<Item>({ keyOf: (item) => item.id }));
    const [on, setOn] = createSignal(false);
    const Maybe = (): null => {
      registry.register(() => (on() ? { id: "a", n: 1 } : undefined));
      return null;
    };
    render(() => <Maybe />);
    flush();
    expect(registry.values()).toEqual([]);

    setOn(true);
    flush();
    expect(registry.values()).toEqual([{ id: "a", n: 1 }]);
  });

  it("applies the normalization once to each value", () => {
    const registry = createRoot(() =>
      createRegistry<Item>({
        keyOf: (item) => item.id,
        normalize: (item) => ({ ...item, n: item.n * 10 }),
      }),
    );
    const n = (): number => 2;
    render(() => <Registered registry={registry} id="a" n={n} />);
    flush();
    expect(registry.values()).toEqual([{ id: "a", n: 20 }]);
  });

  it("adds, replaces in place and removes constants by key (the imperative actions)", () => {
    const registry = createRoot(() =>
      createRegistry<Item>({ keyOf: (item) => item.id, initial: [{ id: "a", n: 1 }] }),
    );
    registry.add({ id: "b", n: 1 });
    registry.add({ id: "c", n: 1 });
    flush();
    expect(ids(registry)).toEqual(["a", "b", "c"]);

    registry.replace({ id: "b", n: 1 }, { id: "b", n: 2 });
    flush();
    expect(registry.values()).toEqual([
      { id: "a", n: 1 },
      { id: "b", n: 2 },
      { id: "c", n: 1 },
    ]);

    registry.remove({ id: "a", n: 0 });
    registry.replace({ id: "missing", n: 0 }, { id: "missing", n: 1 });
    flush();
    expect(ids(registry)).toEqual(["b", "c"]);
  });
});

describe("followRegistry", () => {
  type State = { value: string; resets: number };

  it("applies the value that changed last, and resets once nothing is registered", () => {
    const registry = createRoot(() => createRegistry<string>({ keyOf: (value) => value }));
    const follow = followRegistry<State, string>(
      registry,
      (draft, value) => {
        draft.value = value;
      },
      (draft) => {
        draft.resets += 1;
        draft.value = "";
      },
    );
    const state: State = { value: "", resets: 0 };
    const step = (): State => {
      createRoot(() => follow(state));
      return state;
    };

    registry.add("first");
    flush();
    expect(step()).toEqual({ value: "first", resets: 0 });

    registry.add("second");
    flush();
    expect(step()).toEqual({ value: "second", resets: 0 });

    registry.remove("second");
    flush();
    // A value that leaves applies nothing: the state keeps what was dispatched last.
    expect(step()).toEqual({ value: "second", resets: 0 });

    registry.remove("first");
    flush();
    expect(step()).toEqual({ value: "", resets: 1 });
  });
});

describe("syncById", () => {
  type Axis = { id: string; size: number };

  it("keeps one record per id, the value registered last, and drops the ids that left", () => {
    const map: Record<string, Axis> = {};
    const sources = new Map<string | number, Axis>();
    const a1 = { id: "a", size: 1 };
    const a2 = { id: "a", size: 2 };
    const b = { id: "b", size: 1 };

    syncById(map, [a1, b, a2], sources);
    expect(map).toEqual({ a: a2, b });

    // A record the slice rewrote (a measured size) stays until its source changes.
    map.a = { id: "a", size: 99 };
    syncById(map, [a1, b, a2], sources);
    expect(map.a).toEqual({ id: "a", size: 99 });

    syncById(map, [b], sources);
    expect(map).toEqual({ b });
  });
});
