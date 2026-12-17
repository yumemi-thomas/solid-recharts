// Ported from recharts 3.11.3 src/cartesian/CartesianAxis.tsx RenderedTicksReporter
// (:307-363).
//
// Reports an axis's rendered ticks into the renderedTicks slice so the public
// useXAxisTicks/useYAxisTicks hooks (and the tick-snap inverse scale) can read
// them. Solid deviation: the two useEffects → one registration of the reported ticks
// (state/registry.ts), which the slice follows in the same flush.
import { createMemo } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppStore } from "../state/hooks";
import type { AxisId } from "../state/cartesianAxisSlice";
import type { RenderedTicksEntry } from "../state/renderedTicksSlice";
import type { CartesianTickItem, TickItem } from "../util/types";

// recharts compares the reported ticks with es-toolkit `isEqual` (deep): the four tick
// fields are flat, except that a time-scale tick value may be a Date, compared by time.
const tickValuesAreEqual = (left: unknown, right: unknown): boolean =>
  Object.is(left, right) ||
  (left instanceof Date && right instanceof Date && left.getTime() === right.getTime());

function ticksAreEqual(left: ReadonlyArray<TickItem>, right: ReadonlyArray<TickItem>): boolean {
  return (
    left.length === right.length &&
    left.every((tick, index) => {
      const other = right[index];
      return (
        other != null &&
        tickValuesAreEqual(tick.value, other.value) &&
        Object.is(tick.coordinate, other.coordinate) &&
        Object.is(tick.offset, other.offset) &&
        Object.is(tick.index, other.index)
      );
    })
  );
}

export function RenderedTicksReporter(props: {
  axisType: "xAxis" | "yAxis";
  axisId: AxisId;
  ticks: ReadonlyArray<CartesianTickItem>;
}): JSX.Element {
  const store = useAppStore();
  // The ticks array is new on every update even when its contents are unchanged; recharts keeps the
  // last ticks it dispatched when they are equal (CartesianAxis.tsx:333-363), and so does this memo.
  const reported = createMemo(
    (): RenderedTicksEntry => ({
      axisType: props.axisType,
      axisId: props.axisId,
      // Expose only the external tick shape (drop internal props).
      ticks: props.ticks.map((t) => ({
        value: t.value,
        coordinate: t.coordinate,
        offset: t.offset,
        index: t.index,
      })),
    }),
    {
      equals: (prev, next) =>
        prev.axisId === next.axisId &&
        prev.axisType === next.axisType &&
        ticksAreEqual(prev.ticks, next.ticks),
    },
  );
  // Registered while the axis is mounted: the ticks of an axis leave the store when it unmounts or
  // changes its id, as the cleanup of recharts' second effect removes them.
  store?.actions.renderedTicks.registerRenderedTicks(reported);

  return null;
}
