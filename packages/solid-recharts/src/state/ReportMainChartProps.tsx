// Ported from recharts 3.8.1 src/state/ReportMainChartProps.tsx (commit 7a23854).
//
// Solid deviations: `memo(..., propsAreEqual)` is dropped (Solid doesn't
// re-render; the comparator has no equivalent); `useAppDispatch` + `useEffect` → a
// registration of the props (state/registry.ts), which the layout slice follows in the
// same flush.
import type { JSX } from "@solidjs/web";
import { LayoutType, Margin } from "../util/types";
import { useIsPanorama } from "../context/PanoramaContext";
import { useAppStore } from "./hooks";

/** Props accepted only on the main chart (not the Brush panorama). */
interface MainChartProps {
  layout: LayoutType;
  margin: Partial<Margin>;
}

export const ReportMainChartProps = (props: MainChartProps): JSX.Element => {
  const store = useAppStore();
  // Skip in panorama: the root chart owns these, and Brush reads them from the
  // store, so they must stay stable to avoid a re-render loop.
  const isPanorama = useIsPanorama();
  if (store != null && !isPanorama) {
    store.actions.layout.registerLayout(() => props.layout);
    store.actions.layout.registerMargin(() => props.margin);
  }
  return null;
};
