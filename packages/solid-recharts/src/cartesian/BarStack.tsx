// Ported from recharts 3.11.3 src/cartesian/BarStack.tsx.
// Solid deviations: `resolveDefaultProps`→`merge`; React context → Solid `createContext`;
// `useMemo`→plain object; `React.memo`/`propsAreEqual` omitted (Solid comp granularity).
import { createContext, createMemo, For, Show, untrack, useContext } from "solid-js";
import type { Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import { getNormalizedStackId, type NormalizedStackId, type StackId } from "../util/ChartUtils";
import { useUniqueId } from "../util/useUniqueId";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { useAppSelector } from "../state/hooks";
import {
  inflateRectangle,
  selectMaxStrokeWidthOfStack,
  selectStackRects,
} from "../state/selectors/barStackSelectors";
import { useIsPanorama } from "../context/PanoramaContext";
import { Rectangle, type RectRadius } from "../shape/Rectangle";

export type BarStackProps = {
  /**
   * When two Bars have the same axisId and same stackId, then the two Bars are stacked in the chart.
   * This prop sets the stack ID for all Bar components inside this BarStack component.
   * If undefined, a unique id will be generated automatically.
   *
   * When both BarStack and individual Bar components have stackId defined,
   * the BarStack's stackId wins, and the individual Bar's stackId is ignored.
   */
  stackId?: StackId;
  /**
   * Radius applies only once to all bars inside of this stack group,
   * as if they were one huge bar.
   *
   * @defaultValue 0
   */
  radius?: RectRadius;
  children?: JSX.Element;
};

export type BarStackSettings = {
  stackId: NormalizedStackId;
  radius: RectRadius;
};

const BarStackContext = createContext<BarStackSettings | null>(null);

/**
 * Hook to resolve the stack ID for a Bar component.
 * If a stack ID is provided via props, it is used directly.
 * Otherwise, this will read stack ID from BarStack context if available.
 * If both are undefined, it returns undefined.
 */
export const useStackId = (
  childStackId: StackId | undefined | (() => StackId | undefined),
): NormalizedStackId | undefined => {
  const stackId = useStackIdAccessor(
    typeof childStackId === "function" ? childStackId : () => childStackId,
  );
  // The value hook resolves once, at creation; `useStackIdAccessor` follows the prop.
  return untrack(stackId);
};

/**
 * Reactive form of {@link useStackId} for components that read the stack ID in a
 * tracking scope: recharts re-renders its <Bar> and re-reads `stackId` each time, so
 * toggling the prop re-stacks the bars; here the accessor follows the prop instead.
 * A surrounding <BarStack> always wins, as in `useStackId`.
 */
export const useStackIdAccessor = (
  childStackId: () => StackId | undefined,
): Accessor<NormalizedStackId | undefined> => {
  const stackSettings = useContext(BarStackContext);
  return () => {
    if (stackSettings != null) {
      return stackSettings.stackId;
    }
    const resolved = childStackId();
    return resolved == null ? undefined : getNormalizedStackId(resolved);
  };
};

export const defaultBarStackProps = {
  radius: 0,
} as const satisfies Partial<BarStackProps>;

const getClipPathId = (stackId: NormalizedStackId, index: number): string => {
  return `recharts-bar-stack-clip-path-${stackId}-${index}`;
};

export const useBarStackClipPathUrl = (index: number): string | undefined => {
  const barStackContext = useContext(BarStackContext);
  if (barStackContext == null) {
    return undefined;
  }
  const { stackId } = barStackContext;
  return `url(#${getClipPathId(stackId, index)})`;
};

export const BarStackClipLayer = (props: {
  index: number;
  class?: string;
  /** Event handlers of the layer. One object, because which handlers there are can change. */
  events?: Record<string, unknown>;
  children?: JSX.Element;
}): JSX.Element => {
  // Memoized so `props.index` is read in a tracking scope: when an index-keyed
  // <For> feeds a reactive `entry.originalDataIndex` here, a bare hook call would
  // read it untracked (STRICT_READ_UNTRACKED) and never update.
  const clipPathUrl = createMemo(() => useBarStackClipPathUrl(props.index));
  return (
    <g
      class={["recharts-layer", props.class ?? "recharts-bar-stack-layer"]}
      clip-path={clipPathUrl()}
      {...props.events}
    >
      {props.children}
    </g>
  );
};

/**
 * Grows every rounded corner by the given amount: a stroked rounded rectangle with corner radius `r`
 * has a natural outer contour of radius `r + strokeWidth / 2`.
 * Square corners stay square, matching the miter join of a stroked corner.
 */
export const inflateRadius = (radius: RectRadius, inflation: number): RectRadius => {
  if (inflation === 0) {
    return radius;
  }
  const inflateCorner = (corner: number): number => (corner > 0 ? corner + inflation : corner);
  if (typeof radius === "number") {
    return inflateCorner(radius);
  }
  return [
    inflateCorner(radius[0]),
    inflateCorner(radius[1]),
    inflateCorner(radius[2]),
    inflateCorner(radius[3]),
  ];
};

/**
 * Renders a clipPath that individual bars in the stack reference
 * to achieve rounded corners for the entire stack.
 */
const BarStackClipPath = (props: {
  stackId: NormalizedStackId;
  radius: RectRadius;
}): JSX.Element => {
  const isPanorama = useIsPanorama();
  const positions = useAppSelector((state) => selectStackRects(state, props.stackId, isPanorama));
  const maxStrokeWidth = useAppSelector((state) =>
    selectMaxStrokeWidthOfStack(state, props.stackId, isPanorama),
  );
  /*
   * SVG strokes are centered on the shape outline so half of the stroke is painted outside the shape.
   * A clip path of the exact stack size would clip that outer half away.
   */
  const inflation = createMemo(() => (maxStrokeWidth() ?? 0) / 2);
  const hasPositions = createMemo(() => {
    const pos = positions();
    return pos != null && pos.length > 0;
  });

  return (
    <Show when={hasPositions()}>
      <defs>
        <For each={positions()}>
          {(pos, index) => {
            if (pos == null) {
              return null;
            }
            const inflated = createMemo(() => inflateRectangle(pos, inflation()));
            return (
              <clipPath id={getClipPathId(props.stackId, index())}>
                <Rectangle
                  isAnimationActive={false}
                  isUpdateAnimationActive={false}
                  x={inflated().x}
                  y={inflated().y}
                  width={inflated().width}
                  height={inflated().height}
                  radius={inflateRadius(props.radius, inflation())}
                />
              </clipPath>
            );
          }}
        </For>
      </defs>
    </Show>
  );
};

export const BarStack = (props: BarStackProps): JSX.Element => {
  const merged = resolveDefaultProps(props, defaultBarStackProps);
  const resolvedStackId = useUniqueId("recharts-bar-stack", () =>
    getNormalizedStackId(merged.stackId),
  );
  // The stack's radius is provided to its bars once, as upstream's context value.
  const context: BarStackSettings = {
    stackId: resolvedStackId,
    radius: untrack(() => merged.radius),
  };
  return (
    <BarStackContext value={context}>
      <BarStackClipPath stackId={resolvedStackId} radius={merged.radius} />
      {props.children}
    </BarStackContext>
  );
};
