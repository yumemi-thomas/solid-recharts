// Ported from recharts 3.8.1 src/state/ReportEventSettings.tsx (commit 7a23854).
// memo/propsAreEqual dropped; useAppDispatch + useEffect → a registration of the props
// (state/registry.ts), which the eventSettings slice follows in the same flush.
import type { JSX } from "@solidjs/web";
import { useAppStore } from "./hooks";
import { EventThrottlingProps } from "../util/types";

export const ReportEventSettings = (props: EventThrottlingProps): JSX.Element => {
  const store = useAppStore();
  store?.actions.eventSettings.registerEventSettings(() => ({
    throttleDelay: props.throttleDelay,
    throttledEvents: props.throttledEvents,
  }));
  return null;
};
