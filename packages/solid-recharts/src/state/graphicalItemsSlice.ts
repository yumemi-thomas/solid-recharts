// Ported from recharts 3.8.1 src/state/graphicalItemsSlice.ts (commit 7a23854).
//
// FULL SOLID-NATIVE REWRITE (no Redux/immer — see the state-architecture
// decision). `createSlice` → a factory returning `{ state, actions }` (a Solid
// store + draft-first setters).
//
// Key deviation: recharts matches items for replace/remove by OBJECT REFERENCE
// (`current(state).cartesianItems.indexOf(payload)` + immer `castDraft`). Solid
// stores wrap stored objects in proxies, so a read no longer `===` the raw object
// the caller passed — reference matching can't work. We match by the required
// unique `id` instead, which is the items' real identity and gives identical
// ordering/replacement semantics. (The items are now what the mounted items register,
// see registry.ts, and an item is stored as a copy with opaque `data`, so the id match
// stays.)
import { createMemo } from "solid-js";
import { createRegistry } from "./registry";
import type { GraphicalItemDataKeySource } from "./selectors/effectiveDataKeySelectors";
import { toOpaqueArray } from "./opaque";
import { ChartData } from "./chartDataSlice";
import { AxisId } from "./cartesianAxisSlice";
import { DataKey } from "../util/types";
import { LineSettings } from "./types/LineSettings";
import { AreaSettings } from "./types/AreaSettings";
import { BarSettings } from "./types/BarSettings";
import { ScatterSettings } from "./types/ScatterSettings";
import { PieSettings } from "./types/PieSettings";
import { RadarSettings } from "./types/RadarSettings";
import { RadialBarSettings } from "./types/RadialBarSettings";

/**
 * Unique ID of a graphical item — provided by the user or generated. Used to
 * identify the item in state.
 */
export type GraphicalItemId = string;

export interface GraphicalItemSettings {
  id: GraphicalItemId;
  /**
   * If the item has its own data array it appears here; otherwise data is taken
   * from the chart root `data` prop.
   */
  data: ChartData | undefined;
  dataKey: DataKey<unknown> | undefined;
  /**
   * Hidden items stay in state because some components (e.g. Legend) still show
   * a record for them, and stacks ignore them.
   */
  hide: boolean;
}

export interface BaseCartesianGraphicalItemSettings extends GraphicalItemSettings {
  xAxisId: AxisId;
  yAxisId: AxisId;
  zAxisId: AxisId;
  /**
   * Items inside a Brush panorama must not interact with the main items.
   */
  isPanorama: boolean;
}

// Scatter/RadialBar/Pie/Radar settings are deferred to their verticals; this
// union grows as those land.
export type CartesianGraphicalItemSettings =
  | AreaSettings
  | BarSettings
  | LineSettings
  | ScatterSettings;

export interface BasePolarGraphicalItemSettings extends GraphicalItemSettings {
  angleAxisId: AxisId;
  radiusAxisId: AxisId;
}

export type PolarGraphicalItemSettings = PieSettings | RadarSettings | RadialBarSettings;

export type GraphicalItemsState = {
  /**
   * All cartesian graphical items and their settings. Order is arbitrary; do not
   * assume indexes here match indexes elsewhere.
   */
  cartesianItems: ReadonlyArray<CartesianGraphicalItemSettings>;
  /**
   * All polar graphical items and their settings.
   */
  polarItems: ReadonlyArray<PolarGraphicalItemSettings>;
  /**
   * What decides the effective dataKey of each item (its own dataKey and its axis ids), cartesian
   * items first, read from the item's props. The theme entry of an item depends on the effective
   * dataKeys of all items, and the settings of an item depend on its theme entry (a Bar registers its
   * themed `strokeWidth`, as recharts' Bar.tsx:1486-1535), so the theme counts the items from these
   * and not from the settings, or the settings would be computed from themselves.
   */
  dataKeySources: ReadonlyArray<GraphicalItemDataKeySource>;
};

/** The state a store starts from: the items; their dataKey sources are taken from them. */
export type GraphicalItemsPreloadedState = Pick<
  GraphicalItemsState,
  "cartesianItems" | "polarItems"
>;

export const initialGraphicalItemsState: GraphicalItemsPreloadedState = {
  cartesianItems: [],
  polarItems: [],
};

interface ReplacePayload<T> {
  prev: T;
  next: T;
}

/** What decides the effective dataKey of the item of that id. */
export type GraphicalItemDataKeySourceWithId = GraphicalItemDataKeySource & {
  readonly id: GraphicalItemId;
};

export interface GraphicalItemsActions {
  /**
   * Registers an item's settings for as long as the item is mounted (see registry.ts): recharts'
   * `SetCartesianGraphicalItem`. Call it during the item's setup. `dataKeySource` is read from the
   * item's props (its getters are tracked where the theme reads them): see
   * {@link GraphicalItemsState.dataKeySources}.
   */
  registerCartesianGraphicalItem(
    read: () => CartesianGraphicalItemSettings,
    dataKeySource: GraphicalItemDataKeySourceWithId,
  ): void;
  addCartesianGraphicalItem(item: CartesianGraphicalItemSettings): void;
  replaceCartesianGraphicalItem(payload: ReplacePayload<CartesianGraphicalItemSettings>): void;
  removeCartesianGraphicalItem(item: CartesianGraphicalItemSettings): void;
  /** recharts' `SetPolarGraphicalItem`; see {@link registerCartesianGraphicalItem}. */
  registerPolarGraphicalItem(
    read: () => PolarGraphicalItemSettings,
    dataKeySource: GraphicalItemDataKeySourceWithId,
  ): void;
}

export interface GraphicalItemsSlice {
  readonly state: GraphicalItemsState;
  readonly actions: GraphicalItemsActions;
}

// An item's own `data` array is replaced wholesale with the item, never edited in place, so it is
// stored opaque (see opaque.ts): the many scopes that read the series' rows subscribe to the array,
// not to each row and field.
const withOpaqueData = <T extends GraphicalItemSettings>(item: T): T =>
  item.data == null || Object.isFrozen(item.data)
    ? item
    : { ...item, data: toOpaqueArray(item.data) };

export function createGraphicalItemsSlice(
  initialState: GraphicalItemsPreloadedState = initialGraphicalItemsState,
): GraphicalItemsSlice {
  // The items are what the mounted items register (registry.ts); each array is a new reference when
  // one item changes, as the slice immutability contract (ADR-0002) requires.
  const cartesian = createRegistry<CartesianGraphicalItemSettings>({
    keyOf: (item) => item.id,
    normalize: withOpaqueData,
    initial: initialState.cartesianItems,
  });
  const polar = createRegistry<PolarGraphicalItemSettings>({
    keyOf: (item) => item.id,
    normalize: withOpaqueData,
    initial: initialState.polarItems,
  });

  // Registered beside the items, so in the same order; an item added by hand is its own source.
  const sourceOptions = { keyOf: (source: GraphicalItemDataKeySourceWithId) => source.id };
  const cartesianSources = createRegistry<GraphicalItemDataKeySourceWithId>({
    ...sourceOptions,
    initial: initialState.cartesianItems,
  });
  const polarSources = createRegistry<GraphicalItemDataKeySourceWithId>({
    ...sourceOptions,
    initial: initialState.polarItems,
  });
  const dataKeySources = createMemo((): ReadonlyArray<GraphicalItemDataKeySource> => [
    ...cartesianSources.values(),
    ...polarSources.values(),
  ]);

  const state: GraphicalItemsState = {
    get cartesianItems() {
      return cartesian.values();
    },
    get polarItems() {
      return polar.values();
    },
    get dataKeySources() {
      return dataKeySources();
    },
  };

  const actions: GraphicalItemsActions = {
    registerCartesianGraphicalItem: (read, source) => {
      cartesian.register(read);
      cartesianSources.register(() => source);
    },
    addCartesianGraphicalItem: (item) => {
      cartesian.add(item);
      cartesianSources.add(item);
    },
    replaceCartesianGraphicalItem: ({ prev, next }) => {
      cartesian.replace(prev, next);
      cartesianSources.replace(prev, next);
    },
    removeCartesianGraphicalItem: (item) => {
      cartesian.remove(item);
      cartesianSources.remove(item);
    },
    registerPolarGraphicalItem: (read, source) => {
      polar.register(read);
      polarSources.register(() => source);
    },
  };

  return { state, actions };
}
