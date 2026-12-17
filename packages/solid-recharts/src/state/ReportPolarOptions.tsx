// Ported from recharts 3.8.1 src/state/ReportPolarOptions.tsx (commit 7a23854).
//
// Solid deviations: `useAppDispatch` + `useEffect` → a registration of the payload
// (state/registry.ts), which the polarOptions slice follows in the same flush.
import type { JSX } from "@solidjs/web";
import { PolarChartOptions } from "./polarOptionsSlice";
import { useAppStore } from "./hooks";

export const ReportPolarOptions = (props: PolarChartOptions): JSX.Element => {
  const store = useAppStore();
  store?.actions.polarOptions.registerPolarOptions(() => ({
    cx: props.cx,
    cy: props.cy,
    startAngle: props.startAngle,
    endAngle: props.endAngle,
    innerRadius: props.innerRadius,
    outerRadius: props.outerRadius,
  }));
  return null;
};
