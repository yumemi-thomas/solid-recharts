// Ported from recharts 3.8.1 src/zIndex/ZIndexLayer.tsx (commit 7a23854).
// Solid deviations: `useLayoutEffect` → two-arg `createEffect`; `createPortal` →
// `<Portal mount>`; dispatch → `store.actions.zIndex`. Layers that share a portal are put in the order React
// commits them (see portalOrder.ts), as Solid appends each Portal when its effect runs.
import { createContext, createEffect, createMemo, onSettled, Show, useContext } from "solid-js";
import { isServer, Portal, type JSX } from "@solidjs/web";
import { useAppSelector, useAppStore } from "../state/hooks";
import { selectZIndexPortalElement } from "./zIndexSelectors";
import { useIsInChartContext } from "../context/chartLayoutContext";
import { useIsPanorama } from "../context/PanoramaContext";
import { currentTask, placeRange, type PortalRange, type PortalRangeHolder } from "./portalOrder";

/** The range of the enclosing ZIndexLayer, for the layers nested in it. */
export const PortalRangeContext = createContext<PortalRangeHolder | null>(null);

export interface ZIndexable {
  /**
   * Z-Index of this component and its children. The higher the value,
   * the more on top it will be rendered.
   */
  zIndex?: number;
}

export function ZIndexLayer(props: {
  zIndex: number | undefined;
  children?: JSX.Element;
  /** Receives the range of this layer, for children that the item renders outside of it. */
  rangeHolder?: PortalRangeHolder;
}): JSX.Element {
  const isInChartContext = useIsInChartContext();
  const isPanorama = useIsPanorama();
  const store = useAppStore();
  const zIndexActions = store?.actions.zIndex;

  let lastPortalElement: Element | undefined;
  const registeredZIndexes = new Set<number>();

  const shouldRenderInPortal = createMemo(() => {
    const zIndex = props.zIndex;
    return isInChartContext() && zIndex !== undefined && zIndex !== 0;
  });

  const portalElement = useAppSelector((state) =>
    selectZIndexPortalElement(state, props.zIndex, isPanorama),
  );

  createEffect(
    () => ({
      should: shouldRenderInPortal(),
      zIndex: props.zIndex,
      portal: portalElement(),
    }),
    ({ should, zIndex, portal }) => {
      const actions = zIndexActions;
      if (!should || zIndex === undefined || actions == null) {
        registeredZIndexes.forEach((z) => {
          actions?.unregisterZIndexPortal({ zIndex: z });
        });
        registeredZIndexes.clear();
        lastPortalElement = undefined;
        return;
      }

      if (!registeredZIndexes.has(zIndex)) {
        actions.registerZIndexPortal({ zIndex });
        registeredZIndexes.add(zIndex);
      }

      if (portal) {
        lastPortalElement = portal;
        registeredZIndexes.forEach((z) => {
          if (z !== zIndex) {
            actions.unregisterZIndexPortal({ zIndex: z });
            registeredZIndexes.delete(z);
          }
        });
      }
    },
  );

  onSettled(() => () => {
    registeredZIndexes.forEach((z) => {
      zIndexActions?.unregisterZIndexPortal({ zIndex: z });
    });
    registeredZIndexes.clear();
  });

  const targetElement = createMemo(() => portalElement() ?? lastPortalElement);

  const parentHolder = useContext(PortalRangeContext);
  // The server renders no portals.
  const tree = isServer ? undefined : document.createTextNode("");

  const renderPortal = (mount: Element, tree: Text): JSX.Element => {
    // Solid's Portal puts a marker before and after the content. They are next to these once the portal is in the
    // DOM, and the range moves with them.
    const first = document.createTextNode("");
    const last = document.createTextNode("");
    const range: PortalRange = {
      tree,
      first,
      last,
      get parent(): PortalRange | undefined {
        return parentHolder?.range;
      },
      task: currentTask(),
    };
    const holder: PortalRangeHolder = props.rangeHolder ?? { range: undefined };
    holder.range = range;
    // Created once: when the children of a Portal change, Solid moves its content to the end of the mount, and
    // React leaves it in place.
    const content = <PortalRangeContext value={holder}>{props.children}</PortalRangeContext>;
    const portal = (
      <Portal mount={mount}>
        {first}
        {content}
        {last}
      </Portal>
    );
    // Runs once the Portal has put the content in the DOM, which is later than an effect for some layers.
    onSettled(() => placeRange(mount, range));
    return portal;
  };

  return (
    <>
      {tree}
      <Show when={shouldRenderInPortal()} fallback={props.children}>
        <Show when={tree != null && targetElement()} keyed>
          {(mount) => (tree == null ? undefined : renderPortal(mount, tree))}
        </Show>
      </Show>
    </>
  );
}
