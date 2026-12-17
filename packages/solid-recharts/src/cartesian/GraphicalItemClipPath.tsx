// Ported from recharts 3.11.3 src/cartesian/GraphicalItemClipPath.tsx.
//
// Solid deviations: `useAppSelector` returns accessors, so `useNeedsClip` returns
// `Accessor<boolean>` values (per the reactive-hook porting rule). The component
// derives the clip rect in a `createMemo` (so every read tracks) and renders it
// through `<Show>`.
import { createMemo, Show, type Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import { AxisId } from "../state/cartesianAxisSlice";
import { useAppSelector } from "../state/hooks";
import {
  implicitXAxis,
  implicitYAxis,
  selectXAxisRange,
  selectXAxisSettings,
  selectYAxisRange,
  selectYAxisSettings,
} from "../state/selectors/axisSelectors";
import { usePlotArea } from "../hooks";
import { isFullViewport } from "../util/zoom/viewport";
import type { CartesianViewBoxRequired } from "../util/types";

export interface GraphicalItemClipPathProps {
  xAxisId: AxisId;
  yAxisId: AxisId;
  clipPathId: string;
}

export interface NeedsClip {
  needClip: Accessor<boolean>;
  needClipX: Accessor<boolean>;
  needClipY: Accessor<boolean>;
}

/** An axis id, or a getter for one (read reactively, so a changing id re-derives the clip). */
type AxisIdSource = AxisId | Accessor<AxisId>;

const resolveAxisId = (id: AxisIdSource): AxisId => (typeof id === "function" ? id() : id);

export function useNeedsClip(xAxisId: AxisIdSource, yAxisId: AxisIdSource): NeedsClip {
  const xAxis = useAppSelector(
    (state) => selectXAxisSettings(state, resolveAxisId(xAxisId))?.allowDataOverflow,
  );
  const yAxis = useAppSelector(
    (state) => selectYAxisSettings(state, resolveAxisId(yAxisId))?.allowDataOverflow,
  );

  /*
   * When a dimension is zoomed, the data is drawn into a stretched range that extends past the
   * plotting area, so it must always be clipped - regardless of the axis `allowDataOverflow` prop.
   */
  const zoomedX = useAppSelector((state) => !isFullViewport(state.zoom.x));
  const zoomedY = useAppSelector((state) => !isFullViewport(state.zoom.y));

  const needClipX = createMemo(
    () => (xAxis() ?? implicitXAxis.allowDataOverflow) || (zoomedX() ?? false),
  );
  const needClipY = createMemo(
    () => (yAxis() ?? implicitYAxis.allowDataOverflow) || (zoomedY() ?? false),
  );
  const needClip = createMemo(() => needClipX() || needClipY());

  return { needClip, needClipX, needClipY };
}

/**
 * The area that a graphical item is clipped to.
 * In a dimension that is not clipped (`isXClipped` or `isYClipped` is false),
 * the area reaches past the plot area on both sides.
 */
export type GraphicalItemClipArea = CartesianViewBoxRequired & {
  isXClipped: boolean;
  isYClipped: boolean;
};

/**
 * @returns the area that the graphical item is clipped to; it yields undefined if it is not clipped
 */
export function useGraphicalItemClipArea(
  xAxisId: AxisIdSource,
  yAxisId: AxisIdSource,
): Accessor<GraphicalItemClipArea | undefined> {
  const plotArea = usePlotArea();
  const { needClip, needClipX, needClipY } = useNeedsClip(xAxisId, yAxisId);
  const xAxisRange = useAppSelector((state) =>
    selectXAxisRange(state, resolveAxisId(xAxisId), false),
  );
  const yAxisRange = useAppSelector((state) =>
    selectYAxisRange(state, resolveAxisId(yAxisId), false),
  );

  return createMemo(() => {
    const pa = plotArea();
    if (!needClip() || pa == null) {
      return undefined;
    }
    const xr = needClipX() ? xAxisRange() : undefined;
    const yr = needClipY() ? yAxisRange() : undefined;
    return {
      x: xr ? Math.min(xr[0], xr[1]) : pa.x - pa.width / 2,
      y: yr ? Math.min(yr[0], yr[1]) : pa.y - pa.height / 2,
      width: xr ? Math.abs(xr[1] - xr[0]) : pa.width * 2,
      height: yr ? Math.abs(yr[1] - yr[0]) : pa.height * 2,
      isXClipped: xr != null,
      isYClipped: yr != null,
    };
  });
}

export function GraphicalItemClipPath(props: GraphicalItemClipPathProps): JSX.Element {
  const clipArea = useGraphicalItemClipArea(
    () => props.xAxisId,
    () => props.yAxisId,
  );

  return (
    <Show when={clipArea()}>
      {(r) => (
        <clipPath id={`clipPath-${props.clipPathId}`}>
          <rect x={r().x} y={r().y} width={r().width} height={r().height} />
        </clipPath>
      )}
    </Show>
  );
}
