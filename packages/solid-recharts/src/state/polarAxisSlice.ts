// Ported from recharts 3.8.1 src/state/polarAxisSlice.ts (commit 7a23854).
// FULL SOLID-NATIVE REWRITE (no Redux/immer): createStore + draft-first actions.
// Polar charts are a deferred vertical; this slice is wired into the store so the
// polar axis registration path is ready when Radar/RadialBar/Pie land.
import { createStore } from "solid-js";
import { createRegistry, syncById } from "./registry";
import { AxisId, BaseCartesianAxis, TicksSettings } from "./cartesianAxisSlice";

export type RadiusAxisSettings = BaseCartesianAxis & TicksSettings;
export type AngleAxisSettings = BaseCartesianAxis & TicksSettings;

export type PolarAxisState = {
  radiusAxis: Record<AxisId, RadiusAxisSettings>;
  angleAxis: Record<AxisId, AngleAxisSettings>;
};

export const initialPolarAxisState: PolarAxisState = {
  radiusAxis: {},
  angleAxis: {},
};

export interface PolarAxisActions {
  /**
   * Register a mounted axis's settings (see registry.ts): recharts' `SetRadiusAxisSettings` and
   * `SetAngleAxisSettings`. Call them during the axis's setup.
   */
  registerRadiusAxis(read: () => RadiusAxisSettings | undefined): void;
  registerAngleAxis(read: () => AngleAxisSettings | undefined): void;
}

export interface PolarAxisSlice {
  readonly state: PolarAxisState;
  readonly actions: PolarAxisActions;
}

export function createPolarAxisSlice(
  initialState: PolarAxisState = initialPolarAxisState,
): PolarAxisSlice {
  // What the mounted axes register (registry.ts), one raw record per id.
  const radius = createRegistry<RadiusAxisSettings>({
    initial: Object.values(initialState.radiusAxis),
  });
  const angle = createRegistry<AngleAxisSettings>({
    initial: Object.values(initialState.angleAxis),
  });
  const radiusSources = new Map<AxisId, RadiusAxisSettings>();
  const angleSources = new Map<AxisId, AngleAxisSettings>();

  const [state] = createStore<PolarAxisState>(
    (s) => {
      syncById(s.radiusAxis, radius.values(), radiusSources);
      syncById(s.angleAxis, angle.values(), angleSources);
    },
    { radiusAxis: {}, angleAxis: {} },
  );

  const actions: PolarAxisActions = {
    registerRadiusAxis: radius.register,
    registerAngleAxis: angle.register,
  };

  return { state, actions };
}
