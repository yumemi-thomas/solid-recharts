# Value-memoized selector graph + slice immutability contract

Status: accepted (revises the "no reselect at all" reading of ADR-0001)

Replacing reselect with per-consumer `createMemo` over plain selector functions (ADR-0001) lost _shared_ memoization: every consumer re-ran the full selector chain, so a live tooltip rebuilt the O(series×points) tooltip-axis chain ~10× per mousemove frame and a data update rebuilt the scale chain once per series. We restore upstream's caching contract with a hand-rolled `createSelector` (no dependency): cache nodes keyed per store (WeakMap on root state) and per primitive args, invalidated by input-selector reference comparison, with upstream's result-equality checks. A selector is wrapped iff upstream wraps it — verifiable against `vendor/`.

Reference-based invalidation is only sound if writes change references, so every slice adopts the **slice immutability contract**: nested writes replace objects along the written path (upstream's Redux/immer semantics) instead of Solid-style in-place mutation. Combiners run untracked; tracking flows solely through input-selector reads, which is sound under the contract.

## Known constraint: input selectors must read to the leaf, never return a slice root

A Solid store's **slice-root proxy has a permanently stable reference** — `state.chartData` is the same object before and after `setChartData`, because slices write their fields in place and Solid never swaps the root proxy (unlike Redux, which returns a fresh slice object per action). Two consequences for any wrapped selector:

1. An input selector that returns a whole slice root (e.g. `selectChartDataWithIndexes = state => state.chartData`) can never change reference, so reference-equality caching treats it as forever-unchanged and serves stale results.
2. Because the combiner runs untracked, the input selectors are the _only_ tracked reads. An input that reads only the root (not its leaves) also fails to subscribe to content changes.

So every input selector feeding a wrapped combiner must bottom out in **leaves** — primitives, or arrays/objects the slice replaces wholesale (`state.chartData.chartData` is replaced by `setChartData`, so its reference does change). Composite roots like `ChartDataState` must be split into per-leaf inputs or projected into a fresh object. This diverges from upstream's input shapes (upstream passes whole slice objects, which is safe under Redux) and makes the wrapping materially larger than a mechanical 1:1 mirror of upstream's `createSelector` calls. The public API and behavior stay identical; only the selector _internals_ diverge.

**Status of the wrapping:** landed and verified (full suite green). The leaf-input restructuring was applied to `dataSelectors` (`selectChartDataWithIndexes` / `selectChartDataAndAlwaysIgnoreIndexes` project from leaves), unblocking the full cartesian axis spine:

- applied-values sub-chain: `selectAxisPredicate`, `selectCartesianItemsSettings`, `selectCartesianGraphicalItemsData`, `selectAnyCartesianItemsUsesChartData`, `selectDisplayedData`, `selectAllAppliedValues`;
- stack + domain: `selectCartesianItemsSettingsExceptStacked`, `selectStackedCartesianItemsSettings`, `selectDisplayedStackedData`, `selectStackGroups`, `selectDomainOfStackGroups`, `selectNumericTicksDomain`, `selectNumericalDomain`, `selectAxisDomain`;
- scale + ticks: `selectRealScaleType`, `selectNiceTicks`, `selectAxisDomainIncludingNiceTicks`, `selectCheckedAxisDomain`, `selectConfiguredScale`, `selectAxisScale`, `selectAxisInverseScale`, `selectAxisRangeWithReverse`, `selectAxisRange` (identity wrapper with content-equality — the range tuple is rebuilt fresh each call), `selectCategoricalDomain`, `selectDuplicateDomain`, `selectTicksOfGraphicalItem`.

The regression gate (`test/state/selectors/selectorMemoization.spec.tsx`) proves the whole domain→scale→ticks chain is shared, stays stable across a tooltip/mousemove interaction (both axes), and invalidates on a data change.

**Two selectors deliberately left plain**, because they read a dynamically-keyed slice _record_ and iterate its entries — wrapping would move that iteration untracked and lose reactivity (an ErrorBar registering after first compute went unnoticed → stale domain): `selectDomainOfAllAppliedNumericalValuesIncludingErrorValues` (reads `selectAllErrorBarSettings` = the `errorBars` root) and `selectReferenceElementsDomain`. Their wrapped consumer `selectNumericalDomain` (with `numberDomainEqualityCheck`) still stabilizes the domain reference downstream.

**Remaining follow-up:** the tooltip-axis chain in `tooltipSelectors` (`selectTooltipAxisTicks`, `selectTooltipAxisScale`, `selectTooltipAxisDomain`, …). It now sits on the cached axis spine, so its expensive work is already shared; wrapping the tooltip-specific selectors is a smaller optional increment (the interaction-dependent parts — payload/index/coordinate — must stay live).

## Selector memos (amendment)

Evaluated inside a consumer's `createMemo`, a selector chain is one big computation. Nested selectors read the same store leaves again, in an order that depends on the branches taken. Solid 2.0.5 links a source again when it is re-read non-consecutively during a recompute and another computation subscribed to it after this one. So the consumer's dependency list grew with every recompute: the YAxis ticks memo read 31 sources and held 59 links at mount, 176 after 10 resizes and 423 after 100. `WIDE_SCOPE_DEPS` fired on 95 scenarios of the audit matrix.

Since then, in a chart (its store provider registers the state), a cache node that a computation reads is also a **lazy memo** that evaluates the node. That mirrors reselect, where a selector computes once per state and its consumers read the result. Each memo reads its inputs once per run, and a consumer subscribes to the memos of the selectors it calls. The selectors stay plain functions:

- A call outside of any computation (an event handler, the keyboard middleware asking for the coordinate of the next index) evaluates the cache node and makes no memo. So no memo is kept per index visited.
- Each memo is a root of its own (it is made while another computation runs) and is disposed with the chart.
- Selector calls outside a chart (spec helpers with a plain state) evaluate the node.

Consequences:

- A memo that hands a new but equal value to its subscribers re-runs them for nothing (`UNSTABLE_MEMO_OUTPUT`). The selectors that did so either have narrower inputs, reading what the combiner reads (`selectTooltipPayloadConfigurations`: the item of the trigger and `active` of the keyboard and sync interactions), or keep an empty result (`selectStackedCartesianItemsSettings`, `selectDisplayedStackedData`, `selectStackGroups`). The second kind is not in recharts; a Tier A spec that counts emissions (Pie "should select tooltip payload configuration") rules it out where recharts' new references are observable.
- Bar and Scatter rectangles and points no longer recompute as a side effect of an unrelated store read deep in their chain. Adding or removing an `ErrorBar` gives new shapes in recharts, so the Bar and Scatter selectors read the error bars of their item, as `selectLinePoints` already did (`test/cartesian/ErrorBar.restart.spec.tsx`).
- The re-run budgets count each selector memo as a node: a mount records about 55 more re-runs, and a data update about 37 more. The wall clock went down: the jsdom benchmark of 13 charts went from 10.7 s to 7.8 s, with hovers 30–80% faster.

## Diagnostics (Solid 2.0.5 `@solidjs/diagnostics`)

The test setup fails a test on any Solid diagnostic, with no exception: there is no allowlist, and no budget scenario has an `allow`. The re-run budgets (`test/performance/budgets.json`) capture every scenario with the attribution engine on.

- **Per-row tracking of data (fixed).** A store hands out lazy proxies, so any scope reading N rows through it subscribed to every row and field. The data arrays are replaced wholesale by the contract, so they are stored **opaque** (`state/opaque.ts`): a frozen shallow copy, whose reference is the one source. A reactive input (a Solid store passed as `data`) is read at the boundary with `deep()` in the compute phase.
- **Same pointer position (fixed).** `patched` compares plain objects by value (depth ≤ 3) and keeps the current reference for an equal leaf, which is what immer does for an equal assignment. Re-sending the position of the point already shown re-runs nothing.
- **`IMMUTABLE_UPDATE_IN_STORE` (fixed).** The slices whose values are replaced as a whole (tooltip, graphical items, legend, layout, …) are shallow stores (`createStore(…, { shallow: true })`): a replaced record is one notification, not a spread-copy into a wrapped path. The axis maps, edited per key in place, stay deep with `markRaw` records. No scenario reports it.
- **`WIDE_SCOPE_DEPS` (fixed).** The selector memos above.
- **`HUGE_FAN_IN` / `HUGE_FAN_OUT` (fixed).** Each list derives its rows in one memo, as recharts maps them in one render. It leaves out the rows that draw nothing, with the predicate the component uses, and each row has a static root.
- **`EFFECT_RELAY_TEAR` (fixed).** recharts registers each component's settings from a layout effect (`add`, then `replace` on each change, `remove` on unmount; `src/state/SetGraphicalItem.ts:14-47`). Ported that way, a value derived from props reached the store one flush after the props, and a computation that read both ran once with the new props beside the old settings (86 reports in the gate: Scatter and Pie data, Brush travellers, Treemap and Sankey layouts, Funnel legend, Bar active layer). A component now registers an **accessor** once, when it mounts (`src/state/registry.ts`), and the slice derives its state from the registered accessors (a writable derived store, `createStore(fn)`), so its readers see the settings in the same flush as the props. The order is the order of the components in the tree; the imperative `add` / `replace` / `remove` actions stay for the specs that build a state by hand. The Brush's dragged travellers are a writable memo (`createSignal(fn)`) that follows recharts' `getDerivedStateFromProps` (`Brush.tsx:677-756`), and the Bar's active layer is derived from `isActive` with the end of its transition and the next frame as its only writes (`Bar.tsx:786-811`). The theme counts the items from their dataKey sources (`GraphicalItemsState.dataKeySources`), not from their settings, which depend on the theme. Upstream's extra pre-paint render, where a Scatter or Pie registered its tooltip entry one commit after the item, is not there: two Tier A emission counts are one lower (Pie "should select tooltip payload configuration", itemSorter "should select payload sorted by name").

Props that Solid components read once instead of reactively, for the record: `id` (`useUniqueId`), a `<BarStack>`'s `stackId` and `radius`, the animation controller instance, and `preloadedState`. A `<Bar>`'s own `stackId` follows its prop (`useStackIdAccessor`).

## Considered options

- **Per-store Solid `createMemo` node graph** — first rejected: selectors stop being plain functions, breaking the value-spec test surface and ownerless call sites (middleware), and owner-scoped nodes are exactly the terrain of this repo's past NO_OWNER bugs. Adopted later in the form above (see "Selector memos"). The memos sit behind the plain functions, are made only for reads inside a computation, and are roots of their own disposed with the chart.
- **reselect as a dependency** — rejected: ~2 KB gzip and a dependency for a subset we can hand-roll; keeps ADR-0001's no-Redux-runtime stance intact.
- **Per-slice version counters for invalidation** — rejected: sound but coarse; any tooltip write would invalidate all tooltip-derived caches, giving back most of the win.
- **Leaf-extracting input selectors over in-place writes** — rejected: no global invariant; a future in-place write to any object-typed input silently reintroduces stale caches.
