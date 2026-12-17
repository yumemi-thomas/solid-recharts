// Ported from recharts 3.8.1 src/synchronisation/useChartSynchronisation.tsx
// (commit 7a23854) to Solid 2.0.
//
// recharts wires three React `useEffect`s onto the mitt `eventCenter`:
//   - emit a TOOLTIP_SYNC_EVENT whenever the local active tooltip changes,
//   - listen for TOOLTIP_SYNC_EVENTs from OTHER charts and project them onto this
//     chart's axes per `syncMethod`,
//   - the same pair for brush start/end indexes.
// The Solid port keeps the exact same semantics but over `syncEventCenter`
// (`syncRegistry.ts`, a plain synchronous bus) and Solid `createEffect`s.
//
// Reactivity notes (diagnostics-clean):
//  - Each effect uses the two-arg `createEffect(deps, effect)` form: the first
//    function tracks the reactive inputs and returns them as a tuple, the second
//    runs the side effect (subscribe/emit). Reads inside the side-effect callback
//    are therefore not tracked, and we never write a *local* signal there — emits
//    only call OTHER charts' batched store setters via the registry, which is the
//    sanctioned cross-store write path (no SIGNAL_WRITE_IN_OWNED_SCOPE).
//  - The listener calls `store.actions.tooltip.setSyncInteraction(...)` on the
//    RECEIVING chart's store. It runs synchronously INSIDE the emitting chart's
//    effect apply phase (`syncEventCenter.emit`), where store writes are allowed
//    and are processed in that same flush's continuation — so it must NOT call
//    `flush()`: inside an effect callback that is a no-op and trips
//    FLUSH_IN_EFFECT_CALLBACK.
import { createEffect, createSignal, untrack } from "solid-js";
import { useAppStore } from "../state/hooks";
import {
  selectEventEmitter,
  selectSyncId,
  selectSyncMethod,
} from "../state/selectors/rootPropsSelectors";
import {
  selectActiveTooltipGraphicalItemId,
  selectTooltipAxisTicks,
  selectTooltipDataKey,
  selectTooltipInteractionState,
} from "../state/selectors/tooltipSelectors";
import { selectChartLayout, useViewBox } from "../context/chartLayoutContext";
import type {
  CartesianViewBoxRequired,
  Coordinate,
  LayoutType,
  TickItem,
  TooltipEventType,
} from "../util/types";
import { shallowEqual } from "../util/ShallowEqual";
import { TooltipTrigger } from "../chart/types";
import { TooltipIndex, TooltipSyncState } from "../state/tooltipSlice";
import { ActiveLabel, MouseHandlerDataParam } from "./types";
import { BrushStartEndIndex } from "../context/brushUpdateContext";
import { BRUSH_SYNC_EVENT, SyncId, TOOLTIP_SYNC_EVENT, syncEventCenter } from "./syncRegistry";
import type { RechartsStore } from "../state/store";

const inactiveSyncState: TooltipSyncState = {
  active: false,
  coordinate: undefined,
  dataKey: undefined,
  index: null,
  label: undefined,
  sourceViewBox: undefined,
  graphicalItemId: undefined,
};

/** The wrapper elements of the charts that listen to tooltip events, by their event emitter symbol. */
const chartElements = new Map<symbol, () => HTMLElement | null>();

/** React runs the effects of one commit in tree order, for which the document order stands in. */
function isEarlierInDocument(emitter: symbol, element: HTMLElement | null): boolean {
  const getEmitterElement = chartElements.get(emitter);
  const emitterElement = getEmitterElement && untrack(getEmitterElement);
  return (
    emitterElement != null &&
    element != null &&
    // strictly: a removed chart is "disconnected" as well, and React cleans up removed trees first
    emitterElement.compareDocumentPosition(element) === Node.DOCUMENT_POSITION_FOLLOWING
  );
}

type ListenerInputs = {
  mySyncId: SyncId | undefined;
  myEventEmitter: symbol | undefined;
  syncMethod: ReturnType<typeof selectSyncMethod>;
  tooltipTicks: ReadonlyArray<TickItem> | undefined;
  layout: LayoutType;
  box: CartesianViewBoxRequired | undefined;
};

function areListenerInputsEqual(a: ListenerInputs, b: ListenerInputs): boolean {
  // The view box is a new object on every read, all the others are stable.
  return (
    shallowEqual({ ...a, box: undefined }, { ...b, box: undefined }) && shallowEqual(a.box, b.box)
  );
}

/**
 * Listens for tooltip sync events from other charts and writes the appropriate
 * sync interaction state based on this chart's `syncMethod`. Mirrors recharts'
 * `useTooltipSyncEventsListener` 1:1.
 */
function useTooltipSyncEventsListener(
  store: RechartsStore,
  element: () => HTMLElement | null,
): void {
  const viewBox = useViewBox();
  // A write is visible from the next flush, so this differs from the token of the current
  // subscription for as long as the effects that run together with it.
  const [settledSubscription, setSettledSubscription] = createSignal<symbol | undefined>(undefined);

  const listenerInputs = (): ListenerInputs => ({
    mySyncId: selectSyncId(store.state),
    myEventEmitter: selectEventEmitter(store.state),
    syncMethod: selectSyncMethod(store.state),
    tooltipTicks: selectTooltipAxisTicks(store.state),
    layout: selectChartLayout(store.state),
    box: viewBox(),
  });

  // A chart outside a sync group has no listener and needs no tooltip ticks.
  const subscriptionInputs = () =>
    selectSyncId(store.state) == null ? undefined : listenerInputs();
  createEffect(subscriptionInputs, (subscribedInputs) => {
    if (subscribedInputs == null) return;
    const { myEventEmitter } = subscribedInputs;

    const listener = (incomingSyncId: SyncId, payload: TooltipSyncState, emitter: symbol): void => {
      if (myEventEmitter === emitter) {
        // Don't react to our own emissions.
        return;
      }
      const inputs = untrack(listenerInputs);
      if (inputs.mySyncId !== incomingSyncId) {
        // Not for this chart.
        return;
      }
      /*
       * React runs the cleanups of all effects of a commit before its effects. So when this chart changes
       * in the same commit, it is unsubscribed while the charts before it send their events, and it has
       * its new ticks when the charts after it do. Solid replaces each subscription in its own turn.
       */
      const isResubscribing =
        untrack(settledSubscription) !== subscription ||
        !areListenerInputsEqual(inputs, subscribedInputs);
      if (isResubscribing && isEarlierInDocument(emitter, untrack(element))) {
        return;
      }
      const { syncMethod, tooltipTicks, layout, box } = inputs;

      // Source deactivation (mouseLeave) clears state for ALL sync methods,
      // including sourceViewBox so emission can resume.
      if (payload.active === false) {
        store.actions.tooltip.setSyncInteraction(inactiveSyncState);
        return;
      }

      if (syncMethod === "index") {
        if (box && payload.coordinate && payload.sourceViewBox) {
          const { coordinate } = payload;
          const { x, y } = coordinate;
          const {
            x: sourceX,
            y: sourceY,
            width: sourceWidth,
            height: sourceHeight,
          } = payload.sourceViewBox;
          const scaledCoordinate: Coordinate = {
            ...coordinate,
            x: box.x + (sourceWidth ? (x - sourceX) / sourceWidth : 0) * box.width,
            y: box.y + (sourceHeight ? (y - sourceY) / sourceHeight : 0) * box.height,
          };

          // Scaling alone assumes that both charts place the same index at the same relative
          // position. That is not true when the axes have different scales - for example LineChart
          // puts points on the edges of the plot area, while BarChart puts them in the middle of
          // each band. So along the tooltip axis, snap to where this chart renders the index.
          const tickAtIndex = tooltipTicks?.find(
            (tick) => String(tick.index) === String(payload.index),
          );
          if (tickAtIndex != null) {
            if (layout === "horizontal") {
              scaledCoordinate.x = tickAtIndex.coordinate;
            } else if (layout === "vertical") {
              scaledCoordinate.y = tickAtIndex.coordinate;
            }
          }
          store.actions.tooltip.setSyncInteraction({
            ...payload,
            coordinate: scaledCoordinate,
          });
        } else {
          store.actions.tooltip.setSyncInteraction(payload);
        }
        return;
      }

      if (tooltipTicks == null) {
        // 'value'/function need ticks.
        return;
      }

      let activeTick: TickItem | undefined;
      if (typeof syncMethod === "function") {
        const syncMethodParam: MouseHandlerDataParam = {
          activeTooltipIndex: payload.index == null ? undefined : Number(payload.index),
          isTooltipActive: payload.active,
          activeIndex: payload.index == null ? undefined : Number(payload.index),
          activeLabel: payload.label,
          activeDataKey: payload.dataKey,
          activeCoordinate: payload.coordinate,
        };
        const activeTooltipIndex = syncMethod(tooltipTicks, syncMethodParam);
        activeTick = tooltipTicks[activeTooltipIndex];
      } else if (syncMethod === "value") {
        activeTick = tooltipTicks.find((tick) => String(tick.value) === payload.label);
      }

      const { coordinate } = payload;
      if (coordinate == null || box == null) {
        store.actions.tooltip.setSyncInteraction(inactiveSyncState);
        return;
      }

      if (activeTick == null) {
        // No matching tick (sparse data): hide locally but KEEP sourceViewBox so
        // the emission guard still sees us as "receiving" (no counter-cascade).
        store.actions.tooltip.setSyncInteraction({
          ...inactiveSyncState,
          sourceViewBox: payload.sourceViewBox,
        });
        return;
      }

      const validateChartX = Math.min(coordinate.x, box.x + box.width);
      const validateChartY = Math.min(coordinate.y, box.y + box.height);
      const activeCoordinate: Coordinate = {
        x: layout === "horizontal" ? activeTick.coordinate : validateChartX,
        y: layout === "horizontal" ? validateChartY : activeTick.coordinate,
      };

      store.actions.tooltip.setSyncInteraction({
        active: payload.active,
        coordinate: activeCoordinate,
        dataKey: payload.dataKey,
        index: String(activeTick.index),
        label: payload.label,
        sourceViewBox: payload.sourceViewBox,
        graphicalItemId: payload.graphicalItemId,
      });
    };

    const subscription = Symbol("tooltip sync subscription");
    setSettledSubscription(subscription);
    if (myEventEmitter != null) {
      chartElements.set(myEventEmitter, element);
    }
    syncEventCenter.on(TOOLTIP_SYNC_EVENT, listener);
    // The effect (apply) callback is a leaf scope — return cleanup, don't call
    // onCleanup (which would warn NO_OWNER_CLEANUP). Runs before the next apply.
    return () => {
      syncEventCenter.off(TOOLTIP_SYNC_EVENT, listener);
      if (myEventEmitter != null) {
        chartElements.delete(myEventEmitter);
      }
    };
  });
}

/**
 * Listens for brush sync events from other charts and keeps this chart's data
 * start/end indexes in step. Mirrors recharts' `useBrushSyncEventsListener`.
 */
function useBrushSyncEventsListener(store: RechartsStore): void {
  createEffect(
    () => {
      const mySyncId = selectSyncId(store.state);
      const myEventEmitter = selectEventEmitter(store.state);
      return { mySyncId, myEventEmitter };
    },
    ({ mySyncId, myEventEmitter }) => {
      if (mySyncId == null) {
        return;
      }
      const listener = (
        incomingSyncId: SyncId,
        payload: BrushStartEndIndex,
        emitter: symbol,
      ): void => {
        if (myEventEmitter === emitter) {
          return;
        }
        if (mySyncId === incomingSyncId) {
          store.actions.chartData.setDataStartEndIndexes(payload);
        }
      };
      syncEventCenter.on(BRUSH_SYNC_EVENT, listener);
      return () => {
        syncEventCenter.off(BRUSH_SYNC_EVENT, listener);
      };
    },
  );
}

/**
 * Wires this chart up to RECEIVE synchronisation events from other charts.
 * Creates the chart's event-emitter symbol (used to ignore its own emissions)
 * and registers the tooltip + brush listeners. No-op outside a chart.
 *
 * @param element the chart wrapper
 */
export function useSynchronisedEventsFromOtherCharts(element: () => HTMLElement | null): void {
  const store = useAppStore();
  if (store == null) {
    return;
  }
  // recharts dispatches `createEventEmitter` from a useEffect; do the same via the
  // two-arg createEffect (the effect callback runs in the effect phase, NOT the
  // owned component scope — a direct setup-time write trips SIGNAL_WRITE_IN_OWNED
  // _SCOPE). Effects flush in creation order, so the symbol is set before the
  // emit effect (created later, in the Tooltip) first runs.
  createEffect(
    () => undefined,
    () => store.actions.options.createEventEmitter(),
  );
  useTooltipSyncEventsListener(store, element);
  useBrushSyncEventsListener(store);
}

/**
 * EMITS tooltip sync events to other charts when this chart's active tooltip
 * changes. Mirrors recharts' `useTooltipChartSynchronisation`.
 *
 * Emission is suppressed while `isReceivingSynchronisation` (a non-null
 * `sourceViewBox` on the local sync state) to avoid feedback loops / cascading
 * tooltip clears across charts with mismatched data.
 *
 * @param tooltipEventType resolved by the Tooltip
 * @param trigger resolved by the Tooltip
 * @param activeCoordinate from local interaction state
 * @param activeLabel from local interaction state
 * @param activeIndex from local interaction state
 * @param isTooltipActive from local interaction state
 */
export function useTooltipChartSynchronisation(
  tooltipEventType: () => TooltipEventType | undefined,
  trigger: () => TooltipTrigger,
  activeCoordinate: () => Coordinate | undefined,
  activeLabel: () => ActiveLabel,
  activeIndex: () => TooltipIndex | undefined,
  isTooltipActive: () => boolean,
): void {
  const store = useAppStore();
  if (store == null) {
    return;
  }
  const viewBox = useViewBox();

  // Match the effect dependencies before converting labels for the wire.
  // Distinct Dates with equal timestamps must reach custom sync methods.
  let lastEmitted:
    | {
        dependencies: ReadonlyArray<unknown>;
        coordinate: Coordinate | undefined;
        box: CartesianViewBoxRequired | undefined;
      }
    | undefined;
  let lastSyncId: SyncId | undefined;
  // Where the active tooltip was sent that other charts still show. Undefined if there is none.
  let activeElsewhere: { syncId: SyncId; emitter: symbol } | undefined;

  // The other charts keep the tooltip this chart sent them until they get an inactive event.
  const deactivateElsewhere = (): void => {
    if (activeElsewhere != null) {
      const { syncId, emitter } = activeElsewhere;
      activeElsewhere = undefined;
      syncEventCenter.emit(TOOLTIP_SYNC_EVENT, syncId, inactiveSyncState, emitter);
    }
  };

  // Unmounting under the pointer fires no mouseleave.
  createEffect(
    () => undefined,
    () => deactivateElsewhere,
  );

  createEffect(
    () => {
      // Build the *plain* (snapshotted) payload in the COMPUTE phase, where store
      // reads track and STRICT_READ_UNTRACKED doesn't apply. The apply phase then
      // only emits — it never reads store proxies (which would warn).
      const syncId = selectSyncId(store.state);
      if (syncId == null) return undefined;
      const eventEmitterSymbol = selectEventEmitter(store.state);
      const tooltipState = store.state.tooltip.syncInteraction;
      // sourceViewBox (not `active`) flags that we're currently RECEIVING sync.
      const isReceivingSynchronisation = tooltipState.sourceViewBox != null;

      const box = viewBox();
      const rawCoordinate = activeCoordinate();
      const rawLabel = activeLabel();
      const payload: TooltipSyncState = {
        active: isTooltipActive(),
        coordinate: rawCoordinate == null ? undefined : { ...rawCoordinate },
        dataKey: selectTooltipDataKey(store.state, tooltipEventType(), trigger()),
        index: activeIndex() ?? null,
        label: typeof rawLabel === "number" ? String(rawLabel) : rawLabel,
        sourceViewBox: box == null ? undefined : { ...box },
        graphicalItemId: selectActiveTooltipGraphicalItemId(store.state),
      };
      // Without an interaction the coordinate comes from `defaultIndex`. recharts then makes a new one,
      // and sends it, whenever one of these changes, even if it ends up in the same place.
      const isFromDefaultIndex =
        rawCoordinate != null &&
        selectTooltipInteractionState(store.state, tooltipEventType(), trigger(), undefined)
          .coordinate == null;
      const coordinateSources = isFromDefaultIndex
        ? [selectTooltipAxisTicks(store.state), store.state.tooltip.tooltipItemPayloads]
        : [rawCoordinate];
      return {
        eventEmitterSymbol,
        syncId,
        isReceivingSynchronisation,
        payload,
        dependencies: [
          selectSyncMethod(store.state),
          rawLabel,
          payload.active,
          payload.index,
          payload.dataKey,
          payload.graphicalItemId,
          eventEmitterSymbol,
          ...coordinateSources,
        ],
      };
    },
    (current) => {
      if (current?.syncId !== lastSyncId) {
        // Charts of another syncId have not seen the last event.
        deactivateElsewhere();
        lastSyncId = current?.syncId;
        lastEmitted = undefined;
      }
      if (current == null) return;
      const { eventEmitterSymbol, syncId, isReceivingSynchronisation, payload, dependencies } =
        current;
      if (isReceivingSynchronisation) {
        // Receiving sync — don't echo events back out. The other chart has replaced the tooltip
        // that this one sent, so once receiving ends the same tooltip is news again.
        if (activeElsewhere != null) {
          activeElsewhere = undefined;
          lastEmitted = undefined;
        }
        return;
      }
      if (eventEmitterSymbol == null) {
        // Used outside a chart context — bail silently.
        return;
      }
      if (
        lastEmitted != null &&
        shallowEqual(dependencies, lastEmitted.dependencies) &&
        shallowEqual(payload.coordinate, lastEmitted.coordinate) &&
        shallowEqual(payload.sourceViewBox, lastEmitted.box)
      )
        return;
      lastEmitted = { dependencies, coordinate: payload.coordinate, box: payload.sourceViewBox };
      activeElsewhere = payload.active ? { syncId, emitter: eventEmitterSymbol } : undefined;
      syncEventCenter.emit(TOOLTIP_SYNC_EVENT, syncId, payload, eventEmitterSymbol);
    },
  );
}

/**
 * EMITS brush sync events to other charts when the brush start/end indexes
 * change. Mirrors recharts' `useBrushChartSynchronisation`.
 */
export function useBrushChartSynchronisation(): void {
  const store = useAppStore();
  if (store == null) {
    return;
  }
  createEffect(
    () => {
      const syncId = selectSyncId(store.state);
      const eventEmitterSymbol = selectEventEmitter(store.state);
      const brushStartIndex = store.state.chartData.dataStartIndex;
      const brushEndIndex = store.state.chartData.dataEndIndex;
      return { syncId, eventEmitterSymbol, brushStartIndex, brushEndIndex };
    },
    ({ syncId, eventEmitterSymbol, brushStartIndex, brushEndIndex }) => {
      if (
        syncId == null ||
        brushStartIndex == null ||
        brushEndIndex == null ||
        eventEmitterSymbol == null
      ) {
        return;
      }
      const payload: BrushStartEndIndex = {
        startIndex: brushStartIndex,
        endIndex: brushEndIndex,
      };
      untrack(() => {
        syncEventCenter.emit(BRUSH_SYNC_EVENT, syncId, payload, eventEmitterSymbol);
      });
    },
  );
}
