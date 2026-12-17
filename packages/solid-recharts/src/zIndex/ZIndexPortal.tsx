// Ported from recharts 3.11.3 src/zIndex/ZIndexPortal.tsx.
// Solid deviations: `useLayoutEffect` → two-arg `createEffect`; `className` → `class`.
import { createEffect, createMemo, createSignal, For, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import { selectAllRegisteredZIndexes } from "./zIndexSelectors";

function ZIndexSvgPortal(props: { zIndex: number; isPanorama: boolean }): JSX.Element {
  const store = useAppStore();
  const zIndexActions = store?.actions.zIndex;
  const [gRef, setGRef] = createSignal<SVGGElement | undefined>();

  createEffect(
    () => ({
      zIndex: props.zIndex,
      isPanorama: props.isPanorama,
      element: gRef(),
    }),
    ({ zIndex, isPanorama, element }) => {
      const actions = zIndexActions;
      if (element != null && actions != null) {
        actions.registerZIndexPortalElement({
          zIndex,
          element,
          isPanorama,
        });
      }
    },
  );

  onSettled(() => {
    const zIndex = props.zIndex;
    const isPanorama = props.isPanorama;
    return () => {
      zIndexActions?.unregisterZIndexPortalElement({
        zIndex,
        isPanorama,
      });
    };
  });

  // Focus listeners on a portal container make <g> tabbable in Chromium without tabindex={-1}
  return (
    <g
      ref={setGRef}
      tabindex={-1}
      style={{ outline: "none" }}
      class={`recharts-zIndex-layer_${props.zIndex}`}
    />
  );
}

export const AllZIndexPortals = (props: {
  children?: JSX.Element;
  isPanorama: boolean;
}): JSX.Element => {
  const allRegisteredZIndexes = useAppSelector(selectAllRegisteredZIndexes);
  const negativeZIndexes = createMemo(() =>
    (allRegisteredZIndexes() ?? []).filter((zIndex) => zIndex < 0),
  );
  const positiveZIndexes = createMemo(() =>
    (allRegisteredZIndexes() ?? []).filter((zIndex) => zIndex > 0),
  );

  return (
    <>
      <For each={negativeZIndexes()}>
        {(zIndex) => <ZIndexSvgPortal zIndex={zIndex} isPanorama={props.isPanorama} />}
      </For>
      {props.children}
      <For each={positiveZIndexes()}>
        {(zIndex) => <ZIndexSvgPortal zIndex={zIndex} isPanorama={props.isPanorama} />}
      </For>
    </>
  );
};
