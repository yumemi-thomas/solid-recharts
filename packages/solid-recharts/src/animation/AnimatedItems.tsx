// Ported from recharts 3.9.0 src/animation/AnimatedItems.tsx.
//
// Solid 2.0 port of the reusable array-data animation wrapper shared by all the
// graphical items (Bar/Scatter/Funnel/Pie/Radar/RadialBar/Area/Line).
// Deviations from the React reference:
//   - React re-renders to advance frames; here the frame driver is `JavascriptAnimate`,
//     which holds a `t` signal and re-invokes the render-prop child reactively from JSX.
//   - `useRef` → a plain `{ current }` ref object ([[useAnimationStartSnapshot]]).
//   - `useState` → `createSignal`; `useMemo` → `createMemo`.
//   - The animation is driven by the v3.9 engine ([[AnimationHandle]] +
//     [[AnimationController]]) via `JavascriptAnimate`, so a test can inject a
//     deterministic controller through `AnimationControllerProvider`.
//   - A keyed `<Show when={animationId()}>` wraps the driver so a new animation
//     cycle remounts it cleanly (same NO_OWNER-safe shape Bar already used).
import { type Accessor, createMemo, createSignal, onCleanup, untrack, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAnimationId } from "../util/useAnimationId";
import { noop } from "../util/DataUtils";
import { useAnimationStartSnapshot, type MutableRef } from "./useAnimationStartSnapshot";
import {
  matchAnimationItems,
  matchByIndex,
  type AnimationItem,
  type AnimationMatchByProp,
} from "./matchBy";
import type { CartesianLayout, PolarLayout } from "../util/types";
import type { EasingInput } from "./easing";
import { JavascriptAnimate } from "./JavascriptAnimate";

/**
 * Tracks animation start/end and exposes an `isAnimating` accessor.
 */
export function useAnimationCallbacks(
  onAnimationStart?: () => void,
  onAnimationEnd?: () => void,
): {
  isAnimating: () => boolean;
  handleAnimationStart: () => void;
  handleAnimationEnd: () => void;
} {
  // ownedWrite: handleAnimationEnd can fire from the driver's effect-cleanup when
  // a mid-animation chart is disposed (route/soft navigation) — a legal teardown.
  const [isAnimating, setIsAnimating] = createSignal(false, { ownedWrite: true });

  const handleAnimationStart = (): void => {
    onAnimationStart?.();
    setIsAnimating(true);
  };

  const handleAnimationEnd = (): void => {
    onAnimationEnd?.();
    setIsAnimating(false);
  };

  return { isAnimating, handleAnimationStart, handleAnimationEnd };
}

/**
 * Interpolates tagged animation items at a given normalized time. Receives the
 * matched/added/removed changes and returns the items Recharts will render.
 *
 * @since 3.9
 */
export type AnimationInterpolateFn<ItemType, LayoutType extends CartesianLayout | PolarLayout> = (
  items: ReadonlyArray<AnimationItem<ItemType>> | null,
  animationElapsedTime: number,
  layout: LayoutType,
) => ReadonlyArray<ItemType>;

/** What one frame of the animation renders. */
export type AnimatedItemsFrame<ItemType> = {
  items: ReadonlyArray<ItemType>;
  animationElapsedTime: number;
  isEntrance: boolean;
};

export type AnimatedItemsProps<ItemType, LayoutType extends CartesianLayout | PolarLayout> = {
  /** Opaque input to detect when a new animation should start (changes by reference → new cycle). */
  animationInput: unknown;
  /** Prefix for the generated animation ID. */
  animationIdPrefix: string;
  /** The target items to animate towards. */
  items: ReadonlyArray<ItemType> | undefined;
  /** Ref holding previous items — used to detect first render vs data update. */
  previousItemsRef: MutableRef<ReadonlyArray<ItemType> | null | undefined>;
  /** Whether animation is active. */
  isAnimationActive: boolean | "auto";
  /** Delay in ms before animation begins. */
  animationBegin: number;
  /** Duration of animation in ms. */
  animationDuration: number;
  /** Easing function or named easing. */
  animationEasing: EasingInput;
  /** Called when the animation begins. */
  onAnimationStart?: () => void;
  /** Called when the animation completes. */
  onAnimationEnd?: () => void;
  /** The interpolation function — either the default or user-provided. */
  animationInterpolateFn: AnimationInterpolateFn<ItemType, LayoutType>;
  /** Strategy for matching previous items to next items during animation. */
  animationMatchBy?: AnimationMatchByProp<ItemType>;
  /** Optional guard for committing the previous-items ref. Default: `(t) => t > 0`. */
  shouldUpdatePreviousRef?: (animationElapsedTime: number) => boolean;
  /** Render with interpolated items + animation state. Called again for every frame. */
  children?: (
    items: ReadonlyArray<ItemType>,
    animationElapsedTime: number,
    isEntrance: boolean,
  ) => JSX.Element;
  /**
   * Like `children`, but called once per animation with the frame as an accessor.
   * The shapes stay mounted and only their attributes change from frame to frame (recharts #8064, #8229).
   * Wins over `children`.
   */
  renderFrame?: (frame: Accessor<AnimatedItemsFrame<ItemType>>) => JSX.Element;
  layout: LayoutType;
};

/**
 * A reusable animation wrapper for array-based chart data.
 *
 * @since 3.9
 */
export function AnimatedItems<ItemType, LayoutType extends CartesianLayout | PolarLayout>(
  props: AnimatedItemsProps<ItemType, LayoutType>,
): JSX.Element {
  const animationId = useAnimationId(
    () => props.animationInput,
    () => props.animationIdPrefix,
  );
  // The ref holder is created once by the owning item and never swapped.
  const previousItemsRef = untrack(() => props.previousItemsRef);
  const snapshot = useAnimationStartSnapshot<ReadonlyArray<ItemType> | null | undefined>(
    animationId,
    previousItemsRef,
  );

  // An item that hides and appears again plays its entrance from the start.
  onCleanup(() => {
    previousItemsRef.current = null;
  });

  const rawPrevItems = createMemo<ReadonlyArray<ItemType> | null>(
    () => snapshot.startValue() ?? null,
  );
  const animationItems = createMemo<ReadonlyArray<AnimationItem<ItemType>> | null>(() =>
    matchAnimationItems(rawPrevItems(), props.items, props.animationMatchBy ?? matchByIndex),
  );

  const computeItems = (
    animationElapsedTime: number,
  ): ReadonlyArray<ItemType> | null | undefined => {
    const items = props.items;
    const stepData =
      items == null
        ? items
        : props.animationInterpolateFn(
            animationItems(),
            animationElapsedTime,
            untrack(() => props.layout),
          );
    const canUpdate = props.shouldUpdatePreviousRef
      ? props.shouldUpdatePreviousRef(animationElapsedTime)
      : animationElapsedTime > 0;
    snapshot.syncStepValue(stepData, animationElapsedTime, canUpdate);
    return stepData;
  };

  return (
    <Show when={animationId()} keyed>
      {(keyedAnimationId) => {
        // Upstream refreshes the start snapshot after the t=1 frame, so a render that follows that
        // frame is no longer an entrance. Here the end of the animation is that render. When the
        // last frame and the end come in one batch (as in a browser), the flag stays true.
        let isLastFrameRendered = false;
        const [isEntranceOver, setIsEntranceOver] = createSignal(false, { ownedWrite: true });
        const isEntrance = (): boolean => rawPrevItems() == null && !isEntranceOver();

        const onAnimationEnd = (): void => {
          props.onAnimationEnd?.();
          if (isLastFrameRendered) {
            setIsEntranceOver(true);
          }
        };

        const step = (animationElapsedTime: number): ReadonlyArray<ItemType> | null | undefined => {
          const items = computeItems(animationElapsedTime);
          isLastFrameRendered = animationElapsedTime === 1 && items != null;
          return items;
        };

        const renderStable = (time: Accessor<number>): JSX.Element => {
          const currentStep = createMemo(() => {
            const animationElapsedTime = time();
            const items = step(animationElapsedTime);
            return items == null ? undefined : { items, animationElapsedTime };
          });
          const frame = createMemo((): AnimatedItemsFrame<ItemType> | undefined => {
            const current = currentStep();
            return current == null ? undefined : { ...current, isEntrance: isEntrance() };
          });
          return <Show when={frame()}>{(current) => props.renderFrame?.(current)}</Show>;
        };

        return (
          <JavascriptAnimate
            animationId={keyedAnimationId}
            duration={props.animationDuration}
            begin={props.animationBegin}
            easing={props.animationEasing}
            isActive={props.isAnimationActive}
            onAnimationStart={props.onAnimationStart ?? noop}
            onAnimationEnd={onAnimationEnd}
            renderStable={props.renderFrame == null ? undefined : renderStable}
          >
            {(animationElapsedTime) => {
              const items = step(animationElapsedTime);
              return items == null
                ? null
                : props.children?.(items, animationElapsedTime, isEntrance());
            }}
          </JavascriptAnimate>
        );
      }}
    </Show>
  );
}
