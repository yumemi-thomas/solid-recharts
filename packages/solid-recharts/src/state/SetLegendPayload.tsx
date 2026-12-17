// Ported from recharts 3.8.1 src/state/SetLegendPayload.tsx (commit 7a23854).
//
// Registers a graphical item's legend payload. Deviations: the two useLayoutEffects
// (add/replace, remove) → a registration (state/registry.ts), which leaves the legend
// when the item unmounts; the entry carries the graphical item's `id`.
// Returns nothing.
import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { selectChartLayout } from "../context/chartLayoutContext";
import { useAppSelector, useAppStore } from "./hooks";
import { useIsPanorama } from "../context/PanoramaContext";
import { LegendPayload } from "../component/DefaultLegendContent";

export function SetLegendPayload(props: {
  id: string;
  legendPayload: ReadonlyArray<LegendPayload>;
}): JSX.Element {
  const store = useAppStore();
  const isPanorama = useIsPanorama();

  // Panorama mirrors never contribute to the legend.
  if (store != null && !isPanorama) {
    store.actions.legend.registerLegendPayload(() => ({
      id: props.id,
      items: props.legendPayload,
    }));
  }

  return null;
}

/** A polar item inside a cartesian chart does not render, so it has no legend either. */
export function SetPolarLegendPayload(props: {
  id: string;
  legendPayload: ReadonlyArray<LegendPayload>;
}): JSX.Element {
  const layout = useAppSelector(selectChartLayout);
  return (
    <Show when={layout() === "centric" || layout() === "radial"}>
      <SetLegendPayload id={props.id} legendPayload={props.legendPayload} />
    </Show>
  );
}
