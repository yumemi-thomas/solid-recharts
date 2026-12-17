// Ported from recharts 3.8.1 src/state/SetTooltipEntrySettings.tsx (commit 7a23854).
//
// Deviations: the two useLayoutEffects (add/replace, remove) become a registration
// (state/registry.ts), the idiom Line/Bar/Area use for their graphical-item
// registration. Returns null (renders nothing) — it
// exists purely to register the item's tooltip payload entry in the store.
import type { JSX } from "@solidjs/web";
import { useAppStore } from "./hooks";
import { TooltipPayloadConfiguration } from "./tooltipSlice";
import { useIsPanorama } from "../context/PanoramaContext";

export function SetTooltipEntrySettings(props: {
  tooltipEntrySettings: TooltipPayloadConfiguration;
}): JSX.Element {
  const store = useAppStore();
  const isPanorama = useIsPanorama();

  // Panorama graphical items never contribute to the Tooltip payload.
  if (store != null && !isPanorama) {
    store.actions.tooltip.registerTooltipEntrySettings(() => props.tooltipEntrySettings);
  }

  return null;
}
