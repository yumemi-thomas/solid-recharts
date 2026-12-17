// Ported from recharts 3.8.1 src/state/referenceElementsSlice.ts (commit 7a23854).
//
// FULL SOLID-NATIVE REWRITE (no Redux/immer — see the state-architecture
// decision). `createSlice` → a factory returning `{ state, actions }` (a Solid
// store + draft-first setters), wired into state/store.ts.
//
// Key deviation: recharts matches dots/areas/lines for removal by OBJECT
// REFERENCE (`current(state).dots.findIndex(dot => dot === payload)`). Solid
// stores wrap stored objects in proxies, so a read no longer `===` the raw
// object the caller passed — reference matching can't work. Each settings object
// therefore carries a generated `id` (the Report* component mints it via
// useUniqueId) and we match by `id`, the same proxy-safe strategy as
// graphicalItemsSlice / tooltipSlice / legendSlice.
import { createRegistry } from "./registry";
import type { AxisId } from "./cartesianAxisSlice";
import type { IfOverflow } from "../util/IfOverflow";
import type { ReferenceLineSegment } from "../cartesian/ReferenceLine";

export type ReferenceElementSettings = {
  /**
   * Deviation from recharts: a stable id used for proxy-safe removal (recharts
   * matches by object reference, which Solid store proxies break).
   */
  id: string;
  yAxisId: AxisId;
  xAxisId: AxisId;
  ifOverflow: IfOverflow;
};

export type ReferenceDotSettings = ReferenceElementSettings & {
  x: unknown;
  y: unknown;
  r: number;
};

export type ReferenceAreaSettings = ReferenceElementSettings & {
  x1: unknown;
  x2: unknown;
  y1: unknown;
  y2: unknown;
};

export type ReferenceLineSettings = ReferenceElementSettings & {
  x: unknown;
  y: unknown;
  segment: ReferenceLineSegment | undefined;
};

export type ReferenceElementState = {
  dots: ReadonlyArray<ReferenceDotSettings>;
  areas: ReadonlyArray<ReferenceAreaSettings>;
  lines: ReadonlyArray<ReferenceLineSettings>;
};

export const initialReferenceElementState: ReferenceElementState = {
  dots: [],
  areas: [],
  lines: [],
};

export interface ReferenceElementsActions {
  /**
   * Register a reference element's settings for as long as it is mounted (see registry.ts): recharts'
   * `ReportReferenceDot` / `Area` / `Line` dispatches. Call them during the element's setup.
   */
  registerDot(read: () => ReferenceDotSettings | undefined): void;
  addDot(dot: ReferenceDotSettings): void;
  removeDot(dot: ReferenceDotSettings): void;
  registerArea(read: () => ReferenceAreaSettings | undefined): void;
  addArea(area: ReferenceAreaSettings): void;
  removeArea(area: ReferenceAreaSettings): void;
  registerLine(read: () => ReferenceLineSettings | undefined): void;
  addLine(line: ReferenceLineSettings): void;
  removeLine(line: ReferenceLineSettings): void;
}

export interface ReferenceElementsSlice {
  readonly state: ReferenceElementState;
  readonly actions: ReferenceElementsActions;
}

export function createReferenceElementsSlice(
  initialState: ReferenceElementState = initialReferenceElementState,
): ReferenceElementsSlice {
  // What the mounted reference elements register (registry.ts), matched by id.
  const dots = createRegistry<ReferenceDotSettings>({
    keyOf: (dot) => dot.id,
    initial: initialState.dots,
  });
  const areas = createRegistry<ReferenceAreaSettings>({
    keyOf: (area) => area.id,
    initial: initialState.areas,
  });
  const lines = createRegistry<ReferenceLineSettings>({
    keyOf: (line) => line.id,
    initial: initialState.lines,
  });

  const state: ReferenceElementState = {
    get dots() {
      return dots.values();
    },
    get areas() {
      return areas.values();
    },
    get lines() {
      return lines.values();
    },
  };

  const actions: ReferenceElementsActions = {
    registerDot: dots.register,
    addDot: dots.add,
    removeDot: dots.remove,
    registerArea: areas.register,
    addArea: areas.add,
    removeArea: areas.remove,
    registerLine: lines.register,
    addLine: lines.add,
    removeLine: lines.remove,
  };

  return { state, actions };
}
