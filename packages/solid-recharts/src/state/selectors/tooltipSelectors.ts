// Ported from recharts 3.8.1 src/state/selectors/tooltipSelectors.ts +
// state/selectors/selectors.ts (the tooltip half), merged into one module.
//
// MAJOR DEVIATION (documented): recharts builds a fully parallel domain→scale→
// ticks chain for the "tooltip axis" (≈20 selectors: applied values, stack
// groups, reference-element domains, nice ticks…). The port instead REUSES the
// regular cartesian axis selectors keyed by the tooltip axis type+id
// (selectAxisDomain/selectAxisScale/selectAxisRange/selectDuplicateDomain/
// selectCategoricalDomain/selectRealScaleType). For a cartesian chart the tooltip
// axis IS the categorical X (horizontal) / Y (vertical) axis, and those selectors
// already span every graphical item on the axis — so the result matches for the
// single- and multi-series cases. What's deferred by the reuse: reference-element
// contributions to the tooltip-axis domain (ReferenceLine/Area/Dot — themselves
// not yet ported). Only the tick OFFSET is tooltip-specific, so combineTicksOf-
// TooltipAxis is ported verbatim. The public parameterized selectors (consumed by
// <Tooltip>) are plain functions; memoization comes from useAppSelector.
import { sortBy } from "../../util/collectionUtils";
import { RechartsRootState } from "../store";
import {
  AxisRange,
  RenderableAxisSettings,
  combineAllAppliedValues,
  combineAreasDomain,
  combineAxisDomain,
  combineAxisDomainWithNiceTicks,
  combineDisplayedData,
  combineDotsDomain,
  combineGraphicalItemsData,
  combineGraphicalItemsSettings,
  combineLinesDomain,
  combineNiceTicks,
  combineNumericalDomain,
  filterReferenceElements,
  itemAxisPredicate,
  selectAxisRange,
  selectAxisScale,
  selectCategoricalDomain,
  selectDomainDefinition,
  selectDomainFromUserPreference,
  selectDomainOfAllAppliedNumericalValuesIncludingErrorValues,
  selectDomainOfStackGroups,
  selectDuplicateDomain,
  selectHasBar,
  selectReferenceAreas,
  selectReferenceDots,
  selectReferenceLines,
  selectRealScaleType,
  selectTooltipAxis,
} from "./axisSelectors";
import { GraphicalItemSettings } from "../graphicalItemsSlice";
import { selectChartLayout } from "../../context/chartLayoutContext";
import {
  calculateCartesianTooltipPos,
  calculatePolarTooltipPos,
  isCategoricalAxis,
} from "../../util/ChartUtils";
import { inRangeOfSector } from "../../util/PolarUtils";
import { selectPolarViewBox } from "./polarAxisSelectors";
import {
  AxisType,
  CartesianLayout,
  CategoricalDomain,
  CategoricalDomainItem,
  Coordinate,
  DataKey,
  LayoutType,
  NumberDomain,
  PolarCoordinate,
  PolarLayout,
  PolarViewBoxRequired,
  RechartsScaleType,
  RelativePointer,
  TickItem,
  TooltipEventType,
} from "../../util/types";
import { combineAxisRangeWithReverse } from "./combiners/combineAxisRangeWithReverse";
import { combineRealScaleType } from "./combiners/combineRealScaleType";
import {
  calculateActiveTickIndex,
  getActiveCartesianCoordinate,
  getActivePolarCoordinate,
  isInCartesianRange,
} from "../../util/getActiveCoordinate";
import { ActiveTooltipProps } from "../tooltipSlice";
import { ChartData } from "../chartDataSlice";
import { selectChartDataWithIndexes } from "./dataSelectors";
import { shallowEqual } from "../../util/ShallowEqual";
import { isNotNil } from "../../util/DataUtils";
import { isWellBehavedNumber } from "../../util/isWellBehavedNumber";
import { RechartsScale, rechartsScaleFactory } from "../../util/scale/RechartsScale";
import {
  TooltipIndex,
  TooltipInteractionState,
  TooltipPayload,
  TooltipPayloadConfiguration,
} from "../tooltipSlice";
import { TooltipTrigger } from "../../chart/types";
import { RenderableAxisType, selectTooltipAxisType } from "./selectTooltipAxisType";
import { createSelector } from "../createSelector";
import { selectTooltipAxisId } from "./selectTooltipAxisId";
import { selectTooltipState } from "./selectTooltipState";
import { selectTooltipPayloadSearcher } from "./selectTooltipPayloadSearcher";
import { selectChartOffsetInternal } from "./selectChartOffsetInternal";
import { selectChartHeight, selectChartWidth } from "./containerSelectors";
import { combineActiveLabel, combineActiveTickValue } from "./combiners/combineActiveLabel";
import { combineActiveTooltipIndex } from "./combiners/combineActiveTooltipIndex";
import { combineConfiguredScale } from "./combiners/combineConfiguredScale";
import { combineCoordinateForDefaultIndex } from "./combiners/combineCoordinateForDefaultIndex";
import { combineTooltipInteractionState } from "./combiners/combineTooltipInteractionState";
import { combineTooltipPayload } from "./combiners/combineTooltipPayload";
import { combineTooltipPayloadConfigurations } from "./combiners/combineTooltipPayloadConfigurations";
import { ActiveLabel } from "../../synchronisation/types";
import { selectTooltipEventType } from "./selectTooltipEventType";
import { selectAllUnfilteredGraphicalItems } from "./graphicalItemSelectors";
import { selectIsZoomed, selectZoom } from "./zoomSelectors";
import { transformCoordinateByCameraZoom } from "../../util/zoom/transform";
import { selectChartName, selectStackOffsetType } from "./rootPropsSelectors";

// The tooltip never renders inside a Brush panorama, so isPanorama is always false.
const NOT_PANORAMA = false;

export { selectAllUnfilteredGraphicalItems, selectTooltipAxis };

export const selectTooltipAxisDataKey = (state: RechartsRootState): DataKey<unknown> | undefined =>
  selectTooltipAxis(state)?.dataKey;

const selectTooltipReferenceDotsDomain = (state: RechartsRootState): NumberDomain | undefined =>
  combineDotsDomain(
    filterReferenceElements(
      selectReferenceDots(state),
      selectTooltipAxisType(state),
      selectTooltipAxisId(state),
    ),
    selectTooltipAxisType(state),
  );

const selectTooltipReferenceAreasDomain = (state: RechartsRootState): NumberDomain | undefined =>
  combineAreasDomain(
    filterReferenceElements(
      selectReferenceAreas(state),
      selectTooltipAxisType(state),
      selectTooltipAxisId(state),
    ),
    selectTooltipAxisType(state),
  );

const selectTooltipReferenceLinesDomain = (state: RechartsRootState): NumberDomain | undefined =>
  combineLinesDomain(
    filterReferenceElements(
      selectReferenceLines(state),
      selectTooltipAxisType(state),
      selectTooltipAxisId(state),
    ),
    selectTooltipAxisType(state),
  );

const selectTooltipReferenceElementsDomain = (
  state: RechartsRootState,
): NumberDomain | undefined => {
  const dotsDomain = selectTooltipReferenceDotsDomain(state);
  const linesDomain = selectTooltipReferenceLinesDomain(state);
  const areasDomain = selectTooltipReferenceAreasDomain(state);
  const domains = [dotsDomain, linesDomain, areasDomain].filter(
    (domain): domain is NumberDomain => domain != null,
  );
  if (domains.length === 0) {
    return undefined;
  }
  return [
    Math.min(...domains.map((domain) => domain[0])),
    Math.max(...domains.map((domain) => domain[1])),
  ];
};

const selectTooltipNumericalDomain = (state: RechartsRootState): NumberDomain | undefined =>
  combineNumericalDomain(
    selectTooltipAxis(state),
    selectDomainDefinition(state, selectTooltipAxisType(state), selectTooltipAxisId(state)),
    selectDomainFromUserPreference(state, selectTooltipAxisType(state), selectTooltipAxisId(state)),
    selectDomainOfStackGroups(
      state,
      selectTooltipAxisType(state),
      selectTooltipAxisId(state),
      NOT_PANORAMA,
    ),
    selectDomainOfAllAppliedNumericalValuesIncludingErrorValues(
      state,
      selectTooltipAxisType(state),
      selectTooltipAxisId(state),
      NOT_PANORAMA,
    ),
    selectTooltipReferenceElementsDomain(state),
    selectChartLayout(state),
    selectTooltipAxisType(state),
  );

const selectTooltipAxisPredicate: (
  state: RechartsRootState,
) => (item: GraphicalItemSettings) => boolean = createSelector(
  [selectTooltipAxisType, selectTooltipAxisId],
  itemAxisPredicate,
);
export const selectAllGraphicalItemsSettings: (
  state: RechartsRootState,
) => ReadonlyArray<GraphicalItemSettings> = createSelector(
  [selectAllUnfilteredGraphicalItems, selectTooltipAxis, selectTooltipAxisPredicate],
  combineGraphicalItemsSettings,
);
export const selectTooltipGraphicalItemsData: (state: RechartsRootState) => ChartData =
  createSelector([selectAllGraphicalItemsSettings], combineGraphicalItemsData);
const selectAnyTooltipItemUsesChartData: (state: RechartsRootState) => boolean = createSelector(
  [selectAllGraphicalItemsSettings],
  (items) => items.some((item) => !item.data),
);
export const selectTooltipDisplayedData: (state: RechartsRootState) => ChartData = createSelector(
  [selectTooltipGraphicalItemsData, selectChartDataWithIndexes],
  combineDisplayedData,
);
const selectAllTooltipAppliedValues: (
  state: RechartsRootState,
) => ReturnType<typeof combineAllAppliedValues> = createSelector(
  [
    selectTooltipDisplayedData,
    selectTooltipAxis,
    selectAllGraphicalItemsSettings,
    selectChartDataWithIndexes,
    selectAnyTooltipItemUsesChartData,
    selectTooltipGraphicalItemsData,
    selectChartLayout,
    selectTooltipAxisType,
  ],
  combineAllAppliedValues,
);
export const selectTooltipAxisDomain: (
  state: RechartsRootState,
) => NumberDomain | CategoricalDomain | undefined = createSelector(
  [
    selectTooltipAxis,
    selectChartLayout,
    selectTooltipDisplayedData,
    selectAllTooltipAppliedValues,
    selectStackOffsetType,
    selectTooltipAxisType,
    selectTooltipNumericalDomain,
  ],
  combineAxisDomain,
);

const selectTooltipNiceTicks = (state: RechartsRootState): ReadonlyArray<number> | undefined =>
  combineNiceTicks(
    selectTooltipAxisDomain(state),
    selectTooltipAxis(state),
    selectTooltipAxisRealScaleType(state),
  );

export const selectTooltipAxisDomainIncludingNiceTicks: (
  state: RechartsRootState,
) => NumberDomain | CategoricalDomain | undefined = createSelector(
  [selectTooltipAxis, selectTooltipAxisDomain, selectTooltipNiceTicks, selectTooltipAxisType],
  combineAxisDomainWithNiceTicks,
  // The domain and the nice ticks are new arrays on every read.
  { resultEqualityCheck: shallowEqual },
);

export const selectTooltipAxisRealScaleType = (
  state: RechartsRootState,
): RechartsScaleType | undefined =>
  selectRealScaleType(state, selectTooltipAxisType(state), selectTooltipAxisId(state)) ??
  combineRealScaleType(selectTooltipAxis(state), selectHasBar(state), selectChartName(state));

const selectTooltipAxisRange = (state: RechartsRootState): AxisRange | undefined =>
  selectAxisRange(state, selectTooltipAxisType(state), selectTooltipAxisId(state), NOT_PANORAMA);

export const selectTooltipAxisRangeWithReverse: (
  state: RechartsRootState,
) => AxisRange | undefined = createSelector(
  [selectTooltipAxis, selectTooltipAxisRange],
  combineAxisRangeWithReverse,
);

// Pie does not set the domain of its axes, but its Tooltip still indexes the data entries.
const selectTooltipAxisScaleWithoutItems: (state: RechartsRootState) => RechartsScale | undefined =
  createSelector(
    [
      selectTooltipAxis,
      selectTooltipAxisRealScaleType,
      selectTooltipAxisDomainIncludingNiceTicks,
      selectTooltipAxisRangeWithReverse,
    ],
    (axis, realScaleType, domain, range) =>
      rechartsScaleFactory(combineConfiguredScale(axis, realScaleType, domain, range)),
  );

export const selectTooltipAxisScale = (state: RechartsRootState): RechartsScale | undefined =>
  selectAxisScale(state, selectTooltipAxisType(state), selectTooltipAxisId(state), NOT_PANORAMA) ??
  selectTooltipAxisScaleWithoutItems(state);

const selectTooltipDuplicateDomain = (
  state: RechartsRootState,
): ReadonlyArray<unknown> | undefined =>
  selectDuplicateDomain(
    state,
    selectTooltipAxisType(state),
    selectTooltipAxisId(state),
    NOT_PANORAMA,
  );

export const selectTooltipCategoricalDomain = (
  state: RechartsRootState,
): ReadonlyArray<unknown> | undefined =>
  selectCategoricalDomain(
    state,
    selectTooltipAxisType(state),
    selectTooltipAxisId(state),
    NOT_PANORAMA,
  );

/** Ported verbatim from tooltipSelectors.ts — the tooltip-specific tick offset. */
const combineTicksOfTooltipAxis = (
  layout: LayoutType,
  axis: RenderableAxisSettings,
  realScaleType: string | undefined,
  scale: RechartsScale | undefined,
  range: AxisRange | undefined,
  duplicateDomain: ReadonlyArray<unknown> | undefined,
  categoricalDomain: ReadonlyArray<unknown> | undefined,
  axisType: RenderableAxisType,
): ReadonlyArray<TickItem> | undefined => {
  if (!axis) {
    return undefined;
  }
  const { type } = axis;

  const isCategorical = isCategoricalAxis(layout, axisType);

  if (!scale) {
    return undefined;
  }

  const offsetForBand =
    realScaleType === "scaleBand" && scale.bandwidth ? scale.bandwidth() / 2 : 2;
  let offset = type === "category" && scale.bandwidth ? scale.bandwidth() / offsetForBand : 0;

  if (axisType === "angleAxis" && range != null && range.length >= 2) {
    offset = range[0] > range[1] ? 2 * offset : 0;
  }

  // Categorical axis whose type is number, or whose scale is not "auto".
  if (isCategorical && categoricalDomain) {
    return categoricalDomain
      .map((entry: unknown, index: number): TickItem | null => {
        const scaled = scale.map(entry);
        if (!isWellBehavedNumber(scaled)) {
          return null;
        }
        return { coordinate: scaled + offset, value: entry, index, offset };
      })
      .filter(isNotNil);
  }

  // When axis has duplicated text, serial numbers are used to generate the scale.
  return scale
    .domain()
    .map((entry: CategoricalDomainItem, index: number): TickItem | null => {
      const scaled = scale.map(entry);
      if (!isWellBehavedNumber(scaled)) {
        return null;
      }
      // Deviation: reference indexes `duplicateDomain[entry]` with a
      // `@ts-expect-error`; the serial case only has a numeric `entry`, so guard.
      const value =
        duplicateDomain != null && typeof entry === "number" ? duplicateDomain[entry] : entry;
      return { coordinate: scaled + offset, value, index, offset };
    })
    .filter(isNotNil);
};

// ---------------------------------------------------------------------------
// Public parameterized selectors (consumed by <Tooltip>). Settings come in as
// args — the Tooltip passes its resolved (eventType, trigger, defaultIndex).
// ---------------------------------------------------------------------------

const pickTooltipEventType = (
  _state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
): TooltipEventType | undefined => tooltipEventType;
const pickTrigger = (
  _state: RechartsRootState,
  _tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
): TooltipTrigger => trigger;
const pickDefaultIndex = (
  _state: RechartsRootState,
  _tooltipEventType: TooltipEventType | undefined,
  _trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): TooltipIndex | undefined => defaultIndex;

// Memoized as in recharts (selectors.ts:78-96). recharts' input is the tooltip state, which every
// write replaces; here a write replaces the node it changes (ADR-0002), so the inputs are the nodes
// the combiner reads, and the combiner reads them through the tooltip state.
export const selectTooltipInteractionState: (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
) => TooltipInteractionState = createSelector(
  [
    selectTooltipState,
    (state: RechartsRootState) => state.tooltip.axisInteraction,
    (state: RechartsRootState) => state.tooltip.itemInteraction,
    (state: RechartsRootState) => state.tooltip.keyboardInteraction,
    (state: RechartsRootState) => state.tooltip.syncInteraction,
    (state: RechartsRootState) => state.tooltip.settings,
    pickTooltipEventType,
    pickTrigger,
    pickDefaultIndex,
  ],
  (
    tooltipState,
    _axis,
    _item,
    _keyboard,
    _sync,
    _settings,
    tooltipEventType,
    trigger,
    defaultIndex,
  ) => combineTooltipInteractionState(tooltipState, tooltipEventType, trigger, defaultIndex),
);

const selectActiveIndexOfInteraction: (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
) => TooltipIndex | null = createSelector(
  [
    selectTooltipInteractionState,
    (state: RechartsRootState) => selectTooltipDisplayedData(state),
    (state: RechartsRootState) => selectTooltipAxisDataKey(state),
    (state: RechartsRootState) => selectTooltipAxisDomain(state),
  ],
  combineActiveTooltipIndex,
);

/**
 * The active index. Without an interaction index nothing else is read, so a chart without an active
 * tooltip does not depend on the data through it.
 */
export const selectActiveIndex = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): TooltipIndex | null =>
  selectTooltipInteractionState(state, tooltipEventType, trigger, defaultIndex).index == null
    ? null
    : selectActiveIndexOfInteraction(state, tooltipEventType, trigger, defaultIndex);

// Memoized as in recharts (selectors.ts): an item-triggered tooltip filters the configurations into
// a new array, which would defeat the payload cache below. recharts' input is the tooltip state,
// which every write replaces; here a write replaces the node it changes (ADR-0002), so the inputs
// are what the combiner reads, and the combiner reads them through the tooltip state. Of the keyboard and the
// sync interactions it reads only `active`, and of the item interaction the item of the trigger: a move to the
// next item, which recharts' combiner answers with a new array of the same configurations, does not compute it
// again.
export const selectTooltipPayloadConfigurations: (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
) => ReadonlyArray<TooltipPayloadConfiguration> = createSelector(
  [
    selectTooltipState,
    (state: RechartsRootState) => state.tooltip.tooltipItemPayloads,
    (
      state: RechartsRootState,
      _tooltipEventType: TooltipEventType | undefined,
      trigger: TooltipTrigger,
    ) =>
      trigger === "hover"
        ? state.tooltip.itemInteraction.hover.graphicalItemId
        : state.tooltip.itemInteraction.click.graphicalItemId,
    (state: RechartsRootState) => state.tooltip.syncInteraction.active,
    (state: RechartsRootState) => state.tooltip.keyboardInteraction.active,
    pickTooltipEventType,
    pickTrigger,
    pickDefaultIndex,
  ],
  (tooltipState, _payloads, _item, _sync, _keyboard, tooltipEventType, trigger, defaultIndex) =>
    combineTooltipPayloadConfigurations(tooltipState, tooltipEventType, trigger, defaultIndex),
);

export const selectCoordinateForDefaultIndex = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): Coordinate | PolarCoordinate | undefined =>
  defaultIndex == null
    ? undefined
    : combineCoordinateForDefaultIndex(
        selectChartWidth(state),
        selectChartHeight(state),
        selectChartLayout(state),
        selectChartOffsetInternal(state),
        selectTooltipAxisTicks(state),
        defaultIndex,
        selectTooltipPayloadConfigurations(state, tooltipEventType, trigger, defaultIndex),
        selectPolarViewBox(state),
      );

export const selectActiveCoordinate = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): Coordinate | PolarCoordinate | undefined => {
  const interaction = selectTooltipInteractionState(state, tooltipEventType, trigger, defaultIndex);
  return (
    interaction.coordinate ??
    selectCoordinateForDefaultIndex(state, tooltipEventType, trigger, defaultIndex)
  );
};

export const selectActiveLabel = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): ActiveLabel => {
  const index = selectActiveIndex(state, tooltipEventType, trigger, defaultIndex);
  return index == null ? undefined : combineActiveLabel(selectTooltipAxisTicks(state), index);
};

const selectActiveTickValue = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): unknown => {
  const index = selectActiveIndex(state, tooltipEventType, trigger, defaultIndex);
  return index == null ? undefined : combineActiveTickValue(selectTooltipAxisTicks(state), index);
};

// Memoized as in recharts (selectors.ts:170-187): every graphical item and the Tooltip read it, and
// building it loops over all the series.
const selectActiveTooltipPayloadOfIndex: (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
) => TooltipPayload | undefined = createSelector(
  [
    selectTooltipPayloadConfigurations,
    selectActiveIndex,
    (state: RechartsRootState) => selectChartDataWithIndexes(state),
    (state: RechartsRootState) => selectTooltipAxisDataKey(state),
    selectActiveTickValue,
    (state: RechartsRootState) => selectTooltipPayloadSearcher(state),
    pickTooltipEventType,
  ],
  (configurations, index, chartData, axisDataKey, activeLabel, searcher, tooltipEventType) =>
    index == null
      ? undefined
      : combineTooltipPayload(
          configurations,
          index,
          chartData,
          axisDataKey,
          activeLabel,
          searcher,
          tooltipEventType,
        ),
);

/**
 * The payload of the active tooltip. Without an active index nothing else is read, so a chart
 * without an active tooltip does not depend on the data through it.
 */
export const selectTooltipPayload = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): TooltipPayload | undefined =>
  selectActiveIndex(state, tooltipEventType, trigger, defaultIndex) == null
    ? undefined
    : selectActiveTooltipPayloadOfIndex(state, tooltipEventType, trigger, defaultIndex);
export const selectIsTooltipActive = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
  defaultIndex: TooltipIndex | undefined,
): { isActive: boolean; activeIndex: TooltipIndex | null } => {
  const interaction = selectTooltipInteractionState(state, tooltipEventType, trigger, defaultIndex);
  const activeIndex = selectActiveIndex(state, tooltipEventType, trigger, defaultIndex);
  return { isActive: interaction.active && activeIndex != null, activeIndex };
};

// ---------------------------------------------------------------------------
// Pointer → active props (mouse hover). Cartesian only; the polar branch of
// recharts' combineActiveProps is deferred with the polar vertical.
// ---------------------------------------------------------------------------

// Memoized, as in recharts: the synchronisation tells by reference whether the ticks have changed.
export const selectTooltipAxisTicks: (
  state: RechartsRootState,
) => ReadonlyArray<TickItem> | undefined = createSelector(
  [
    selectChartLayout,
    selectTooltipAxis,
    selectTooltipAxisRealScaleType,
    selectTooltipAxisScale,
    selectTooltipAxisRangeWithReverse,
    selectTooltipDuplicateDomain,
    selectTooltipCategoricalDomain,
    selectTooltipAxisType,
  ],
  combineTicksOfTooltipAxis,
);

export const selectOrderedTooltipTicks: (
  state: RechartsRootState,
) => ReadonlyArray<TickItem> | undefined = createSelector([selectTooltipAxisTicks], (ticks) =>
  ticks == null ? undefined : sortBy(ticks, [(o: TickItem) => o.coordinate]),
);

const combineActivePolarProps = (
  chartEvent: RelativePointer,
  layout: PolarLayout,
  polarViewBox: PolarViewBoxRequired,
  tooltipAxisType: AxisType,
  tooltipAxisRange: AxisRange,
  tooltipTicks: ReadonlyArray<TickItem>,
  orderedTooltipTicks: ReadonlyArray<TickItem> | undefined,
): ActiveTooltipProps | undefined => {
  const rangeObj = inRangeOfSector(chartEvent, polarViewBox);
  if (rangeObj == null) {
    return undefined;
  }
  const pos = calculatePolarTooltipPos(rangeObj, layout);
  const activeIndex = calculateActiveTickIndex(
    pos,
    orderedTooltipTicks,
    tooltipTicks,
    tooltipAxisType,
    tooltipAxisRange,
  );
  const activeCoordinate = getActivePolarCoordinate(layout, tooltipTicks, activeIndex, rangeObj);
  return { activeIndex: String(activeIndex), activeCoordinate };
};

const combineActiveCartesianProps = (
  chartEvent: RelativePointer,
  layout: CartesianLayout,
  tooltipAxisType: AxisType,
  tooltipAxisRange: AxisRange,
  tooltipTicks: ReadonlyArray<TickItem>,
  orderedTooltipTicks: ReadonlyArray<TickItem> | undefined,
  offset: ReturnType<typeof selectChartOffsetInternal>,
): ActiveTooltipProps | undefined => {
  if (!isInCartesianRange(chartEvent, offset)) {
    return undefined;
  }
  const pos = calculateCartesianTooltipPos(chartEvent, layout);
  const activeIndex = calculateActiveTickIndex(
    pos,
    orderedTooltipTicks,
    tooltipTicks,
    tooltipAxisType,
    tooltipAxisRange,
  );
  const activeCoordinate = getActiveCartesianCoordinate(
    layout,
    tooltipTicks,
    activeIndex,
    chartEvent,
  );
  return { activeIndex: String(activeIndex), activeCoordinate };
};

/**
 * Maps a chart-relative pointer to the active tooltip index + coordinate. Returns
 * undefined when the pointer is outside the plot area or the axis isn't ready.
 */
export const selectActivePropsFromChartPointer = (
  state: RechartsRootState,
  chartPointer: RelativePointer,
): ActiveTooltipProps | undefined => {
  const layout = selectChartLayout(state);
  const tooltipAxisType = selectTooltipAxisType(state);
  const tooltipAxisRange = selectTooltipAxisRangeWithReverse(state);
  const tooltipTicks = selectTooltipAxisTicks(state);
  if (layout == null || tooltipAxisRange == null || tooltipTicks == null) {
    return undefined;
  }
  if (layout === "horizontal" || layout === "vertical") {
    return combineActiveCartesianProps(
      chartPointer,
      layout,
      tooltipAxisType,
      tooltipAxisRange,
      tooltipTicks,
      selectOrderedTooltipTicks(state),
      selectChartOffsetInternal(state),
    );
  }
  const polarViewBox = selectPolarViewBox(state);
  if (polarViewBox == null) {
    return undefined;
  }
  return combineActivePolarProps(
    chartPointer,
    layout,
    polarViewBox,
    tooltipAxisType,
    tooltipAxisRange,
    tooltipTicks,
    selectOrderedTooltipTicks(state),
  );
};

// Zero-arg selector for graphical items (Bar background active state, etc.).
const selectStoredTooltipInteractionState = (state: RechartsRootState): TooltipInteractionState =>
  combineTooltipInteractionState(
    selectTooltipState(state),
    selectTooltipEventType(state, state.tooltip.settings.shared),
    state.tooltip.settings.trigger,
    state.tooltip.settings.defaultIndex,
  );

export const selectActiveTooltipIndex = (state: RechartsRootState): TooltipIndex | null => {
  const interaction = selectStoredTooltipInteractionState(state);
  if (interaction.index == null) return null;
  return combineActiveTooltipIndex(
    interaction,
    selectTooltipDisplayedData(state),
    selectTooltipAxisDataKey(state),
    selectTooltipAxisDomain(state),
  );
};

export const selectActiveTooltipPayload = (
  state: RechartsRootState,
): TooltipPayload | undefined => {
  const tooltipEventType = selectTooltipEventType(state, state.tooltip.settings.shared);
  return selectTooltipPayload(
    state,
    tooltipEventType,
    state.tooltip.settings.trigger,
    state.tooltip.settings.defaultIndex,
  );
};

export const selectActiveTooltipDataPoints: (
  state: RechartsRootState,
) => ReadonlyArray<unknown> | undefined = createSelector(
  [selectActiveTooltipPayload],
  (payload) => {
    if (payload == null) {
      return undefined;
    }
    const dataPoints = payload.map((entry) => entry.payload).filter((entry) => entry != null);
    return Array.from(new Set(dataPoints));
  },
);

export const selectActiveTooltipDataKey = (
  state: RechartsRootState,
): DataKey<unknown> | undefined => selectStoredTooltipInteractionState(state).dataKey;

/** The active tooltip label (one of the chart-data values). Parameterless — reads tooltip settings from state. @since 3.0 */
export const selectActiveTooltipLabel = (state: RechartsRootState): ActiveLabel =>
  combineActiveLabel(selectTooltipAxisTicks(state), selectActiveTooltipIndex(state));

/** Whether the tooltip is currently active. Parameterless — reads tooltip settings from state. @since 3.7 */
export const selectTooltipIsActive = (state: RechartsRootState): boolean =>
  selectStoredTooltipInteractionState(state).active;

/**
 * The active tooltip's coordinate recomputed from its index against the current (zoomed) ticks, so it
 * tracks the data point as the chart zooms/pans, independent of where the pointer is.
 */
const selectActiveTooltipCoordinateFromIndex = (
  state: RechartsRootState,
): Coordinate | undefined => {
  const { trigger, defaultIndex, shared } = state.tooltip.settings;
  return combineCoordinateForDefaultIndex(
    selectChartWidth(state),
    selectChartHeight(state),
    selectChartLayout(state),
    selectChartOffsetInternal(state),
    selectTooltipAxisTicks(state),
    selectActiveTooltipIndex(state) ?? undefined,
    selectTooltipPayloadConfigurations(
      state,
      selectTooltipEventType(state, shared),
      trigger,
      defaultIndex,
    ),
    selectPolarViewBox(state),
  );
};

/**
 * Coordinate used to synthesize chart-wrapper pointer moves. Camera transforms are deliberately not
 * applied because pointer hit-testing runs against the untransformed SVG geometry.
 */
export const selectTooltipPointerCoordinate = (
  state: RechartsRootState,
): Coordinate | undefined => {
  const stored = selectStoredTooltipInteractionState(state).coordinate;
  // While zoomed/panned, the stored pixel coordinate goes stale as the data moves under the chart -
  // panning from an axis or scrollbar, or dragging off the chart, never refreshes it, so the cursor
  // would freeze. Follow the active data point along the zoomed axis using its live index
  // coordinate. Cartesian layouts keep the pointer's perpendicular position when available;
  // polar x/y components must remain paired as one point.
  const activeIndexCoordinate = selectIsZoomed(state)
    ? selectActiveTooltipCoordinateFromIndex(state)
    : undefined;
  if (activeIndexCoordinate != null) {
    const layout = selectChartLayout(state);
    if (stored != null && (layout === "horizontal" || layout === "vertical")) {
      return layout === "horizontal"
        ? { x: activeIndexCoordinate.x, y: stored.y }
        : { x: stored.x, y: activeIndexCoordinate.y };
    }
    return activeIndexCoordinate;
  }
  if (stored) {
    return stored;
  }
  return selectCoordinateForDefaultIndex(
    state,
    selectTooltipEventType(state, state.tooltip.settings.shared),
    state.tooltip.settings.trigger,
    state.tooltip.settings.defaultIndex,
  );
};

/** The active tooltip's cartesian coordinate. Parameterless — reads tooltip settings from state. @since 3.7 */
export const selectActiveTooltipCoordinate = (state: RechartsRootState): Coordinate | undefined => {
  const coordinate = selectTooltipPointerCoordinate(state);
  const offset = selectChartOffsetInternal(state);
  if (coordinate == null || offset == null) {
    return coordinate;
  }
  return transformCoordinateByCameraZoom(
    coordinate,
    { x: offset.left, y: offset.top, width: offset.width, height: offset.height },
    selectChartName(state),
    selectZoom(state),
  );
};

// ---------------------------------------------------------------------------
// Synchronisation accessors (consumed by useTooltipChartSynchronisation). Ported
// from recharts 3.8.1 src/state/selectors/{selectors.ts,tooltipSelectors.ts}.
// ---------------------------------------------------------------------------

/** The dataKey of whatever interaction (axis/item × hover/click) is active. */
export const selectTooltipDataKey = (
  state: RechartsRootState,
  tooltipEventType: TooltipEventType | undefined,
  trigger: TooltipTrigger,
): DataKey<unknown> | undefined => {
  if (tooltipEventType == null) {
    return undefined;
  }
  const tooltipState = selectTooltipState(state);
  if (tooltipEventType === "axis") {
    return trigger === "hover"
      ? tooltipState.axisInteraction.hover.dataKey
      : tooltipState.axisInteraction.click.dataKey;
  }
  return trigger === "hover"
    ? tooltipState.itemInteraction.hover.dataKey
    : tooltipState.itemInteraction.click.dataKey;
};

/** The graphicalItemId of the active interaction (for item-triggered tooltips). */
export const selectActiveTooltipGraphicalItemId = (state: RechartsRootState): string | undefined =>
  selectStoredTooltipInteractionState(state).graphicalItemId;
