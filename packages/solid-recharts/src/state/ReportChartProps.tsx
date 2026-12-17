// Ported from recharts 3.8.1 src/state/ReportChartProps.tsx (commit 7a23854).
// useAppDispatch + useEffect → a registration of the props (state/registry.ts), which the
// rootProps slice follows in the same flush.
import type { JSX } from "@solidjs/web";
import { UpdatableChartOptions } from "./rootPropsSlice";
import { useAppStore } from "./hooks";

export const ReportChartProps = (props: UpdatableChartOptions): JSX.Element => {
  const store = useAppStore();
  store?.actions.rootProps.registerOptions(() => ({ ...props }));
  return null;
};
