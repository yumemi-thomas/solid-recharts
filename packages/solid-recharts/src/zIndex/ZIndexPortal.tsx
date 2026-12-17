// Ported from recharts 3.11.3 src/zIndex/ZIndexPortal.tsx.
// Solid deviations: `useLayoutEffect` → two-arg `createEffect`; `className` → `class`.
import { createEffect, createMemo, For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import { selectAllRegisteredZIndexes } from "./zIndexSelectors";

function ZIndexSvgPortal(props: { zIndex: number; isPanorama: boolean }): JSX.Element {
  const store = useAppStore();
  const zIndexActions = store?.actions.zIndex;
  let element: SVGGElement | undefined;

  // One registration with its cleanup, as recharts' layout effect (ZIndexPortal.tsx:10-18).
  createEffect(
    () => ({ zIndex: props.zIndex, isPanorama: props.isPanorama }),
    ({ zIndex, isPanorama }) => {
      if (element != null) {
        zIndexActions?.registerZIndexPortalElement({ zIndex, element, isPanorama });
      }
      return () => {
        zIndexActions?.unregisterZIndexPortalElement({ zIndex, isPanorama });
      };
    },
  );

  // Focus listeners on a portal container make <g> tabbable in Chromium without tabindex={-1}
  return (
    <g
      ref={(el) => {
        element = el;
      }}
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
