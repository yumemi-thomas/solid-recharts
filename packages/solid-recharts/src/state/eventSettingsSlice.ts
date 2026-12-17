// Ported from recharts 3.8.1 src/state/eventSettingsSlice.ts (commit 7a23854).
// Solid-native slice; immer's `castDraft` is unnecessary with a Solid store.
import { createStore } from "solid-js";
import { createRegistry, followRegistry } from "./registry";
import { EventThrottlingProps } from "../util/types";

export type EventSettingsState = Required<EventThrottlingProps>;

export const initialEventSettingsState: EventSettingsState = {
  throttleDelay: "raf",
  throttledEvents: ["mousemove", "touchmove", "pointermove", "scroll", "wheel"],
};

export interface EventSettingsActions {
  /**
   * Registers the throttling props of the mounted chart root (see registry.ts): recharts'
   * `ReportEventSettings`. Call it during setup.
   */
  registerEventSettings(read: () => EventThrottlingProps | undefined): void;
  setEventSettings(payload: EventThrottlingProps): void;
}

export interface EventSettingsSlice {
  readonly state: EventSettingsState;
  readonly actions: EventSettingsActions;
}

function applyEventSettings(s: EventSettingsState, payload: EventThrottlingProps): void {
  if (payload.throttleDelay != null) {
    s.throttleDelay = payload.throttleDelay;
  }
  if (payload.throttledEvents != null) {
    s.throttledEvents = payload.throttledEvents;
  }
}

export function createEventSettingsSlice(
  initialState: EventSettingsState = initialEventSettingsState,
): EventSettingsSlice {
  const settings = createRegistry<EventThrottlingProps>();
  const [state, setState] = createStore<EventSettingsState>(
    followRegistry(settings, applyEventSettings),
    { ...initialState },
    { shallow: true },
  );

  const actions: EventSettingsActions = {
    registerEventSettings: settings.register,
    setEventSettings: (payload) => setState((s) => applyEventSettings(s, payload)),
  };

  return { state, actions };
}
