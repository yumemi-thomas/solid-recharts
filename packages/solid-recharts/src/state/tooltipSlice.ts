// Ported from recharts 3.8.1 src/state/tooltipSlice.ts (commit 7a23854).
// FULL SOLID-NATIVE REWRITE (no Redux/immer): createStore + draft-first nested
// setters. Deviations: `DataKey<any>` → `DataKey<unknown>`; the by-reference
// matching of `replaceTooltipEntrySettings`/`removeTooltipEntrySettings`
// (recharts `indexOf(prev)`) can't match Solid store proxies, so they match by
// `settings.graphicalItemId` instead — the same proxy-safe strategy as
// graphicalItemsSlice (SetTooltipEntrySettings is the sole caller and each
// graphical item registers exactly one entry, so the id is unique).
import { createStore } from "solid-js";
import { createCollectionActions } from "./createCollectionActions";
import { toOpaqueArray } from "./opaque";
import { patched } from "./patched";
import { TooltipTrigger } from "../chart/types";
import type { NameType, Payload, ValueType } from "../component/DefaultTooltipContent";
import { CartesianViewBoxRequired, Coordinate, DataKey, PolarCoordinate } from "../util/types";
import { AxisId } from "./cartesianAxisSlice";
import { GraphicalItemId } from "./graphicalItemsSlice";

/** One Tooltip can display multiple TooltipPayloadEntries at a time. */
export type TooltipPayloadEntry = Payload<ValueType, NameType>;

export type TooltipEntrySettings = Omit<TooltipPayloadEntry, "payload" | "value"> & {
  nameKey: DataKey<unknown> | undefined;
  /**
   * Line, Area and Radar draw one shape per series, so their Tooltip shows the series color
   * instead of the colors of the active data entry.
   */
  ignoreDataEntryColors?: boolean;
};

/** What Tooltip renders. */
export type TooltipPayload = ReadonlyArray<TooltipPayloadEntry>;

/**
 * `null` means no active index; a `string` is the index into the chart data
 * (the chart provides a searcher that maps it back to data).
 */
export type TooltipIndex = string | null;

export type TooltipPayloadSearcher<T = unknown> = (
  data: T,
  index: TooltipIndex,
  computedData?: unknown,
  nameKey?: DataKey<unknown>,
) => unknown;

export type TooltipPayloadConfiguration = {
  settings: TooltipEntrySettings;
  /** All the data the item provided; the searcher + activeIndex resolve the payload. */
  dataDefinedOnItem: unknown;
  /** The item's preferred tooltip coordinates, instead of relying on the axes. */
  getPosition: (tooltipIndex: NonNullable<TooltipIndex>) => Coordinate | undefined;
  /**
   * The color the graphical item renders the active data entry with, for items that read styles
   * from the data entries and resolve them in their own way. If undefined, the Tooltip uses the
   * `color`, `fill` or `stroke` of the active data entry, and then the color from `settings`.
   */
  getEntryColor?: (entry: unknown) => string | undefined;
};

export type ActiveTooltipProps = {
  activeIndex: TooltipIndex;
  activeCoordinate: Coordinate | undefined;
};

/** `undefined` means "use the chart default". */
export type SharedTooltipSettings = boolean | undefined;

export type TooltipSettingsState = {
  shared: SharedTooltipSettings;
  trigger: TooltipTrigger;
  axisId: AxisId;
  /** "active after interaction ends" (not "always active"); undefined = depends on interaction. */
  active: boolean | undefined;
  /** Set the tooltip active before user interaction. */
  defaultIndex: TooltipIndex | undefined;
};

export type TooltipInteractionState = {
  active: boolean;
  index: TooltipIndex | undefined;
  dataKey: DataKey<unknown> | undefined;
  graphicalItemId: string | undefined;
  coordinate: Coordinate | PolarCoordinate | undefined;
};

export type TooltipSyncState = TooltipInteractionState & {
  label: string | Date | undefined;
  sourceViewBox: CartesianViewBoxRequired | undefined;
};

export const noInteraction: TooltipInteractionState = {
  active: false,
  index: null,
  dataKey: undefined,
  graphicalItemId: undefined,
  coordinate: undefined,
};

export type TooltipState = {
  itemInteraction: {
    click: TooltipInteractionState;
    hover: TooltipInteractionState;
  };
  axisInteraction: {
    click: TooltipInteractionState;
    hover: TooltipInteractionState;
  };
  keyboardInteraction: TooltipInteractionState;
  syncInteraction: TooltipSyncState;
  tooltipItemPayloads: ReadonlyArray<TooltipPayloadConfiguration>;
  settings: TooltipSettingsState;
};

export const initialTooltipState: TooltipState = {
  itemInteraction: { click: noInteraction, hover: noInteraction },
  axisInteraction: { click: noInteraction, hover: noInteraction },
  keyboardInteraction: noInteraction,
  syncInteraction: {
    active: false,
    index: null,
    dataKey: undefined,
    label: undefined,
    coordinate: undefined,
    sourceViewBox: undefined,
    graphicalItemId: undefined,
  },
  tooltipItemPayloads: [],
  settings: {
    shared: undefined,
    trigger: "hover",
    axisId: 0,
    active: false,
    defaultIndex: undefined,
  },
};

export type GraphicalItemTooltipActionPayload = {
  activeIndex: TooltipIndex;
  activeDataKey: DataKey<unknown> | undefined;
  activeCoordinate: Coordinate | undefined;
  activeGraphicalItemId: GraphicalItemId;
};

export type AxisTooltipActionPayload = {
  activeIndex: TooltipIndex;
  activeDataKey: DataKey<unknown> | undefined;
  activeCoordinate?: Coordinate;
};

export type KeyboardTooltipActionPayload = {
  active: boolean;
  activeIndex: TooltipIndex | undefined;
  activeCoordinate: Coordinate | undefined;
};

export interface TooltipActions {
  addTooltipEntrySettings(payload: TooltipPayloadConfiguration): void;
  replaceTooltipEntrySettings(payload: {
    prev: TooltipPayloadConfiguration;
    next: TooltipPayloadConfiguration;
  }): void;
  removeTooltipEntrySettings(payload: TooltipPayloadConfiguration): void;
  setTooltipSettingsState(payload: TooltipSettingsState): void;
  setActiveMouseOverItemIndex(payload: GraphicalItemTooltipActionPayload): void;
  mouseLeaveChart(): void;
  mouseLeaveItem(): void;
  setActiveClickItemIndex(payload: GraphicalItemTooltipActionPayload): void;
  setMouseOverAxisIndex(payload: AxisTooltipActionPayload): void;
  setMouseClickAxisIndex(payload: AxisTooltipActionPayload): void;
  setSyncInteraction(payload: TooltipSyncState): void;
  setKeyboardInteraction(payload: KeyboardTooltipActionPayload): void;
}

export interface TooltipSlice {
  readonly state: TooltipState;
  readonly actions: TooltipActions;
}

const isReadonlyArray = (value: unknown): value is ReadonlyArray<unknown> => Array.isArray(value);

export function createTooltipSlice(
  initialState: TooltipState = initialTooltipState,
  isSynchronised: () => boolean = () => false,
): TooltipSlice {
  // Recharts sends each new pointer coordinate to custom sync methods, even when
  // it snaps to the previous position. Keep the no-op shortcut for local charts.
  function updateInteraction<T extends object>(current: T, patch: Partial<T>): T {
    return isSynchronised() ? { ...current, ...patch } : patched(current, patch);
  }

  const [state, setState] = createStore<TooltipState>(
    {
      itemInteraction: {
        click: { ...initialState.itemInteraction.click },
        hover: { ...initialState.itemInteraction.hover },
      },
      axisInteraction: {
        click: { ...initialState.axisInteraction.click },
        hover: { ...initialState.axisInteraction.hover },
      },
      keyboardInteraction: { ...initialState.keyboardInteraction },
      syncInteraction: { ...initialState.syncInteraction },
      tooltipItemPayloads: [...initialState.tooltipItemPayloads],
      settings: { ...initialState.settings },
    },
    { shallow: true },
  );

  // Deviation: recharts matches `prev` by reference (`indexOf`). An entry is stored as a
  // copy when its data is made opaque (below), so the raw `prev` is not always the stored
  // element. The collection matches by `settings.graphicalItemId` instead, as
  // graphicalItemsSlice does. Each graphical item registers exactly one entry, so the id
  // is unique.
  const entries = createCollectionActions<TooltipPayloadConfiguration>(
    (updater) =>
      setState((s) => {
        const next = updater(s.tooltipItemPayloads);
        if (next !== s.tooltipItemPayloads) {
          s.tooltipItemPayloads = next;
        }
      }),
    (p) => p.settings.graphicalItemId,
  );

  // An entry's `dataDefinedOnItem` (the item's own data, or its per-point payloads) is
  // replaced wholesale with the entry, so it is stored opaque like the graphical item's
  // `data` (see opaque.ts) — and both slices must hand out the same raw rows: the
  // active-point lookup matches a point's `payload` against the tooltip payload by
  // identity.
  const withOpaqueData = (entry: TooltipPayloadConfiguration): TooltipPayloadConfiguration =>
    isReadonlyArray(entry.dataDefinedOnItem) && !Object.isFrozen(entry.dataDefinedOnItem)
      ? { ...entry, dataDefinedOnItem: toOpaqueArray(entry.dataDefinedOnItem) }
      : entry;

  const actions: TooltipActions = {
    addTooltipEntrySettings: (entry) => entries.add(withOpaqueData(entry)),
    replaceTooltipEntrySettings: ({ prev, next }) =>
      entries.replace({ prev, next: withOpaqueData(next) }),
    removeTooltipEntrySettings: entries.remove,
    setTooltipSettingsState(payload) {
      setState((s) => {
        s.settings = payload;
      });
    },
    setActiveMouseOverItemIndex(payload) {
      // Slice immutability contract (ADR-0002): replace each written interaction
      // node so `state.tooltip.<node>` yields a new reference and the selector
      // graph invalidates by input-reference comparison. In-place leaf writes
      // keep the node reference stable, so reference-keyed selectors would never
      // recompute — see the store-proxy-reference-identity memory.
      setState((s) => {
        s.syncInteraction = patched(s.syncInteraction, {
          active: false,
          sourceViewBox: undefined,
        });
        s.keyboardInteraction = patched(s.keyboardInteraction, { active: false });
        s.itemInteraction = updateInteraction(s.itemInteraction, {
          hover: {
            active: true,
            index: payload.activeIndex,
            dataKey: payload.activeDataKey,
            graphicalItemId: payload.activeGraphicalItemId,
            coordinate: payload.activeCoordinate,
          },
        });
      });
    },
    mouseLeaveChart() {
      setState((s) => {
        s.itemInteraction = patched(s.itemInteraction, {
          hover: patched(s.itemInteraction.hover, { active: false }),
        });
        s.axisInteraction = patched(s.axisInteraction, {
          hover: patched(s.axisInteraction.hover, { active: false }),
        });
      });
    },
    mouseLeaveItem() {
      setState((s) => {
        s.itemInteraction = patched(s.itemInteraction, {
          hover: patched(s.itemInteraction.hover, { active: false }),
        });
      });
    },
    setActiveClickItemIndex(payload) {
      setState((s) => {
        s.syncInteraction = patched(s.syncInteraction, {
          active: false,
          sourceViewBox: undefined,
        });
        s.keyboardInteraction = patched(s.keyboardInteraction, { active: false });
        s.itemInteraction = updateInteraction(s.itemInteraction, {
          click: {
            active: true,
            index: payload.activeIndex,
            dataKey: payload.activeDataKey,
            graphicalItemId: payload.activeGraphicalItemId,
            coordinate: payload.activeCoordinate,
          },
        });
      });
    },
    setMouseOverAxisIndex(payload) {
      setState((s) => {
        s.syncInteraction = patched(s.syncInteraction, {
          active: false,
          sourceViewBox: undefined,
        });
        s.keyboardInteraction = patched(s.keyboardInteraction, { active: false });
        s.axisInteraction = updateInteraction(s.axisInteraction, {
          hover: updateInteraction(s.axisInteraction.hover, {
            active: true,
            index: payload.activeIndex,
            dataKey: payload.activeDataKey,
            coordinate: payload.activeCoordinate,
          }),
        });
      });
    },
    setMouseClickAxisIndex(payload) {
      setState((s) => {
        s.syncInteraction = patched(s.syncInteraction, {
          active: false,
          sourceViewBox: undefined,
        });
        s.keyboardInteraction = patched(s.keyboardInteraction, { active: false });
        s.axisInteraction = updateInteraction(s.axisInteraction, {
          click: updateInteraction(s.axisInteraction.click, {
            active: true,
            index: payload.activeIndex,
            dataKey: payload.activeDataKey,
            coordinate: payload.activeCoordinate,
          }),
        });
      });
    },
    setSyncInteraction(payload) {
      setState((s) => {
        s.syncInteraction = payload;
      });
    },
    setKeyboardInteraction(payload) {
      setState((s) => {
        s.keyboardInteraction = updateInteraction(s.keyboardInteraction, {
          active: payload.active,
          index: payload.activeIndex,
          coordinate: payload.activeCoordinate,
        });
      });
    },
  };

  return { state, actions };
}
