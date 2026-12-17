// Ported from recharts 3.8.1 src/state/layoutSlice.ts (commit 7a23854).
// Solid-native slice (no Redux): createStore + draft-first action setters.
import { createStore } from "solid-js";
import { patched } from "./patched";
import { createRegistry, followRegistry } from "./registry";
import { LayoutType, Margin, Size } from "../util/types";

export type ChartLayoutState = {
  layoutType: LayoutType;
  width: number;
  height: number;
  margin: Margin;
  /** How much the chart is zoomed in; used to scale mouse coordinates. */
  scale: number;
};

export const initialChartLayoutState: ChartLayoutState = {
  layoutType: "horizontal",
  width: 0,
  height: 0,
  margin: { top: 5, right: 5, bottom: 5, left: 5 },
  scale: 1,
};

export interface ChartLayoutActions {
  /**
   * Register the props of the mounted chart root (see registry.ts): recharts'
   * `ReportMainChartProps` (layout, margin), `ReportChartMargin` and `ReportChartSize`. Call them
   * during setup.
   */
  registerLayout(read: () => LayoutType | undefined): void;
  registerMargin(read: () => Partial<Margin> | undefined): void;
  registerChartSize(read: () => Size | undefined): void;
  setChartSize(size: Size): void;
  setMargin(margin: Partial<Margin>): void;
  setScale(scale: number): void;
}

export interface ChartLayoutSlice {
  readonly state: ChartLayoutState;
  readonly actions: ChartLayoutActions;
}

// recharts' reducers (vendor/recharts-reference/src/state/layoutSlice.ts).
function applyLayout(s: ChartLayoutState, layoutType: LayoutType): void {
  s.layoutType = layoutType;
}

function applyChartSize(s: ChartLayoutState, size: Size): void {
  s.width = size.width;
  s.height = size.height;
}

function applyMargin(s: ChartLayoutState, margin: Partial<Margin>): void {
  // Slice immutability contract (ADR-0002): replace the margin node.
  s.margin = patched(s.margin, {
    top: margin.top ?? 0,
    right: margin.right ?? 0,
    bottom: margin.bottom ?? 0,
    left: margin.left ?? 0,
  });
}

export function createChartLayoutSlice(
  initialState: ChartLayoutState = initialChartLayoutState,
): ChartLayoutSlice {
  // What the mounted chart root registers (registry.ts); the state keeps the last value applied.
  const layouts = createRegistry<LayoutType>();
  const margins = createRegistry<Partial<Margin>>();
  const sizes = createRegistry<Size>();
  const followLayout = followRegistry(layouts, applyLayout);
  const followMargin = followRegistry(margins, applyMargin);
  const followSize = followRegistry(sizes, applyChartSize);

  const [state, setState] = createStore<ChartLayoutState>(
    (s) => {
      followLayout(s);
      followMargin(s);
      followSize(s);
    },
    {
      ...initialState,
      margin: { ...initialState.margin },
    },
    { shallow: true },
  );

  const actions: ChartLayoutActions = {
    registerLayout: layouts.register,
    registerMargin: margins.register,
    registerChartSize: sizes.register,
    setChartSize: (size) => setState((s) => applyChartSize(s, size)),
    setMargin: (margin) => setState((s) => applyMargin(s, margin)),
    setScale(scale) {
      setState((s) => {
        s.scale = scale;
      });
    },
  };

  return { state, actions };
}
