// Ported from recharts 3.11.3 test/util/useCells.spec.tsx.
// Harness: `rerender` with new children -> a signal that holds a function which creates them.
// The hook yields the props of the cells instead of React elements: `cell.props.fill` -> `cell.fill`.
import { createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, it } from "vitest";
import { renderHook } from "@solidjs/testing-library";
import { useCells } from "../../src/util/useCells";
import { Cell } from "../../src/component/Cell";
import { LabelList } from "../../src/component/LabelList";

function renderUseCells(initialChildren: () => JSX.Element) {
  const [renderChildren, setRenderChildren] = createSignal({ children: initialChildren });
  const { result } = renderHook(() => useCells(() => renderChildren().children()));
  return {
    result,
    rerender: (children: () => JSX.Element) => {
      setRenderChildren({ children });
      flush();
    },
  };
}

describe("useCells", () => {
  it("should return an empty array when there are no children", () => {
    const { result } = renderUseCells(() => undefined);

    expect(result()).toEqual([]);
  });

  it("should return an empty array when no child is a Cell", () => {
    const { result } = renderUseCells(() => <LabelList dataKey="pv" />);

    expect(result()).toEqual([]);
  });

  it("should return the same empty array reference across renders", () => {
    const { result, rerender } = renderUseCells(() => <LabelList dataKey="pv" />);
    const first = result();

    rerender(() => <LabelList dataKey="pv" />);

    expect(result()).toBe(first);
  });

  it("should return the Cell children and skip everything else", () => {
    const { result } = renderUseCells(() => (
      <>
        <LabelList dataKey="pv" />
        <Cell fill="green" />
        <Cell fill="blue" />
      </>
    ));

    expect(result()).toHaveLength(2);
    expect(result().map((cell) => cell.fill)).toEqual(["green", "blue"]);
  });

  it("should return the same reference when the cells re-render unchanged", () => {
    const { result, rerender } = renderUseCells(() => (
      <>
        <Cell fill="green" />
        <Cell fill="blue" />
      </>
    ));
    const first = result();

    rerender(() => (
      <>
        <Cell fill="green" />
        <Cell fill="blue" />
      </>
    ));

    expect(result()).toBe(first);
  });

  it("should return the same reference when a Cell prop is an equal-but-new object", () => {
    const { result, rerender } = renderUseCells(() => <Cell style={{ opacity: 0.5 }} />);
    const first = result();

    rerender(() => <Cell style={{ opacity: 0.5 }} />);

    expect(result()).toBe(first);
  });

  it("should return a new reference when a Cell prop changes", () => {
    const { result, rerender } = renderUseCells(() => <Cell fill="green" />);
    const first = result();

    rerender(() => <Cell fill="orange" />);

    expect(result()).not.toBe(first);
    expect(result()[0]?.fill).toBe("orange");
  });

  it("should return a new reference when a Cell is added", () => {
    const { result, rerender } = renderUseCells(() => <Cell fill="green" />);
    const first = result();

    rerender(() => (
      <>
        <Cell fill="green" />
        <Cell fill="blue" />
      </>
    ));

    expect(result()).not.toBe(first);
    expect(result()).toHaveLength(2);
  });

  it("should return the shared empty array when the last Cell is removed", () => {
    const { result, rerender } = renderUseCells(() => <Cell fill="green" />);

    rerender(() => <LabelList dataKey="pv" />);
    const afterRemoval = result();

    expect(afterRemoval).toEqual([]);

    rerender(() => undefined);

    expect(result()).toBe(afterRemoval);
  });

  it("should return a new reference when a signal behind a Cell prop changes (Solid)", () => {
    const [fill, setFill] = createSignal("green");
    const { result } = renderUseCells(() => <Cell fill={fill()} />);
    const first = result();

    setFill("orange");
    flush();

    expect(result()).not.toBe(first);
    expect(result()[0]?.fill).toBe("orange");
  });
});
