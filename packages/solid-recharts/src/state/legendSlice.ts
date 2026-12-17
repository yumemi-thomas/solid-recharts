// Ported from recharts 3.8.1 src/state/legendSlice.ts (commit 7a23854).
// FULL SOLID-NATIVE REWRITE (no Redux/immer): createStore + draft-first setters.
//
// Deviation: recharts stores `payload: ReadonlyArray<ReadonlyArray<LegendPayload>>`
// and matches entries by reference for replace/remove (`indexOf`). A Solid store
// proxies stored arrays, so reference matching breaks — instead each registered
// entry carries the graphical item's `id` (`{ id, items }`) and replace/remove
// match by it (the same proxy-safe strategy as graphicalItemsSlice/tooltipSlice).
// `selectLegendPayload` flattens `items` back to the reference's flat shape.
import { createStore } from "solid-js";
import { createRegistry, followRegistry } from "./registry";
import { patched } from "./patched";
import { LayoutType, Size } from "../util/types";
import {
  HorizontalAlignmentType,
  LegendItemSorter,
  LegendPayload,
  VerticalAlignmentType,
} from "../component/DefaultLegendContent";
import type { CartesianPosition } from "../cartesian/getCartesianPosition";

export type LegendSettings = {
  layout: LayoutType;
  align: HorizontalAlignmentType;
  verticalAlign: VerticalAlignmentType;
  itemSorter: LegendItemSorter | null;
  position?: CartesianPosition;
  offset?: number;
};

/** One graphical item's registered legend entry, keyed by its id (Solid deviation). */
export type LegendPayloadEntry = {
  id: string;
  items: ReadonlyArray<LegendPayload>;
};

export type LegendState = {
  settings: LegendSettings;
  size: Size;
  payload: ReadonlyArray<LegendPayloadEntry>;
};

export const initialLegendState: LegendState = {
  settings: {
    layout: "horizontal",
    align: "center",
    verticalAlign: "bottom",
    itemSorter: "value",
    position: undefined,
    offset: 0,
  },
  size: { width: 0, height: 0 },
  payload: [],
};

export interface LegendActions {
  /**
   * Registers the size of a Legend that reports it, for as long as it does (see registry.ts): recharts'
   * `LegendSizeDispatcher`. The size goes back to 0 once none is registered. Call it during setup.
   */
  registerLegendSize(read: () => Size | undefined): void;
  setLegendSize(payload: Size): void;
  /** Registers the settings of a mounted Legend (recharts' `LegendSettingsDispatcher`). */
  registerLegendSettings(read: () => LegendSettings | undefined): void;
  /** Registers the legend entries of a mounted graphical item (recharts' `SetLegendPayload`). */
  registerLegendPayload(read: () => LegendPayloadEntry | undefined): void;
  addLegendPayload(payload: LegendPayloadEntry): void;
  removeLegendPayload(payload: LegendPayloadEntry): void;
}

export interface LegendSlice {
  readonly state: LegendState;
  readonly actions: LegendActions;
}

// Slice immutability contract (ADR-0002): replace the nodes, not their leaves.
function applySize(s: LegendState, size: Size): void {
  s.size = patched(s.size, { width: size.width, height: size.height });
}

function applySettings(s: LegendState, settings: LegendSettings): void {
  s.settings = patched(s.settings, {
    align: settings.align,
    layout: settings.layout,
    verticalAlign: settings.verticalAlign,
    itemSorter: settings.itemSorter,
    position: settings.position,
    offset: settings.offset,
  });
}

export function createLegendSlice(initialState: LegendState = initialLegendState): LegendSlice {
  // What the mounted Legends and graphical items register (registry.ts).
  const payload = createRegistry<LegendPayloadEntry>({
    keyOf: (entry) => entry.id,
    initial: initialState.payload,
  });
  const settings = createRegistry<LegendSettings>();
  const sizes = createRegistry<Size>();
  const followSettings = followRegistry(settings, applySettings);
  const followSize = followRegistry(sizes, applySize, (s: LegendState) =>
    applySize(s, { width: 0, height: 0 }),
  );

  const [state, setState] = createStore<LegendState>(
    (s) => {
      s.payload = payload.values();
      followSettings(s);
      followSize(s);
    },
    {
      settings: { ...initialState.settings },
      size: { ...initialState.size },
      payload: [],
    },
    { shallow: true },
  );

  const actions: LegendActions = {
    registerLegendSize: sizes.register,
    setLegendSize: (size) => setState((s) => applySize(s, size)),
    registerLegendSettings: settings.register,
    registerLegendPayload: payload.register,
    addLegendPayload: payload.add,
    removeLegendPayload: payload.remove,
  };

  return { state, actions };
}
