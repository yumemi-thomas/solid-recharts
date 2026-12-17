// Ported from recharts 3.8.1 src/state/brushSlice.ts (commit 7a23854).
// FULL SOLID-NATIVE REWRITE (no Redux). Brush is a deferred vertical; this slice
// is wired into the store so the offset can read `brush.height` (0 by default).
import { createStore } from "solid-js";
import { createRegistry, followRegistry } from "./registry";
import { Padding } from "../util/types";

/**
 * Of all Brush properties, only `height` has a default and is always defined.
 * The others are nullable and computed from offsets/margins when not set.
 */
export type BrushSettings = {
  x: number | undefined;
  y: number | undefined;
  width: number | undefined;
  height: number;
  padding: Padding;
};

export const initialBrushState: BrushSettings = {
  // Zero, not undefined: without a Brush every brush dimension is 0.
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
};

export interface BrushActions {
  /**
   * Registers the settings of a mounted Brush (see registry.ts): recharts' `BrushSettingsDispatcher`,
   * whose cleanup resets them. Call it during setup.
   */
  registerBrushSettings(read: () => BrushSettings | undefined): void;
}

export interface BrushSlice {
  readonly state: BrushSettings;
  readonly actions: BrushActions;
}

// The reducer replaces the whole settings object (or resets to initial when null); draft-first
// assignment of every field applies the full replacement.
function applyBrushSettings(s: BrushSettings, payload: BrushSettings | null): void {
  const next = payload ?? initialBrushState;
  s.x = next.x;
  s.y = next.y;
  s.width = next.width;
  s.height = next.height;
  s.padding = { ...next.padding };
}

export function createBrushSlice(initialState: BrushSettings = initialBrushState): BrushSlice {
  const settings = createRegistry<BrushSettings>();
  const follow = followRegistry(settings, applyBrushSettings, (s: BrushSettings) =>
    applyBrushSettings(s, null),
  );
  const [state] = createStore<BrushSettings>(
    (s) => follow(s),
    {
      ...initialState,
      padding: { ...initialState.padding },
    },
    { shallow: true },
  );

  const actions: BrushActions = {
    registerBrushSettings: settings.register,
  };

  return { state, actions };
}
