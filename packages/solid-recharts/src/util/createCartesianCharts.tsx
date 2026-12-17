// Ported from recharts 3.8.1 src/util/createCartesianCharts.tsx.
// Solid-native: React.ComponentType → `(props) => JSX.Element`. The layout
// binding wrapper spreads the user props then sets `layout` as a static
// attribute LAST, so the bound layout wins over any passed value; the public
// type omits `layout` so TS rejects it too.
import type { JSX } from "@solidjs/web";
import { AreaChart as OriginalAreaChart } from "../chart/AreaChart";
import { BarChart as OriginalBarChart } from "../chart/BarChart";
import { LineChart as OriginalLineChart } from "../chart/LineChart";
import { ComposedChart as OriginalComposedChart } from "../chart/ComposedChart";
import { ScatterChart as OriginalScatterChart } from "../chart/ScatterChart";
import { FunnelChart as OriginalFunnelChart } from "../chart/FunnelChart";
import type { XAxisProps } from "../cartesian/XAxis";
import type { YAxisProps } from "../cartesian/YAxis";
import type { ZAxisProps } from "../cartesian/ZAxis";
import type { AreaProps } from "../cartesian/Area";
import type { BarProps } from "../cartesian/Bar";
import type { LineProps } from "../cartesian/Line";
import type { ScatterProps } from "../cartesian/Scatter";
import type { FunnelProps } from "../cartesian/Funnel";
import type { TooltipProps } from "../component/Tooltip";
import type { NameType, ValueType } from "../component/DefaultTooltipContent";
import type { CartesianChartProps } from "./types";

type Component<P> = (props: P) => JSX.Element;
type ChartComponent<TData> = Component<Omit<CartesianChartProps<TData>, "layout">>;

export type TypedHorizontalChartContext<TData, TCategorical, TNumerical, TComponents> = {
  AreaChart: ChartComponent<TData>;
  BarChart: ChartComponent<TData>;
  LineChart: ChartComponent<TData>;
  ComposedChart: ChartComponent<TData>;
  ScatterChart: ChartComponent<TData>;
} & Omit<
  {
    [K in keyof TComponents]: K extends "XAxis"
      ? Component<XAxisProps<TData, TCategorical>>
      : K extends "YAxis"
        ? Component<YAxisProps<TData, TNumerical>>
        : K extends "ZAxis"
          ? Component<ZAxisProps<TData, TNumerical>>
          : K extends "Area"
            ? Component<AreaProps<TData, TNumerical>>
            : K extends "Bar"
              ? Component<BarProps<TData, TNumerical>>
              : K extends "Line"
                ? Component<LineProps<TData, TNumerical>>
                : K extends "Scatter"
                  ? Component<ScatterProps<TData, TNumerical>>
                  : K extends "Tooltip"
                    ? Component<
                        TooltipProps<Extract<TNumerical, ValueType>, Extract<keyof TData, NameType>>
                      >
                    : TComponents[K];
  },
  "Funnel" | "FunnelChart"
>;

export type TypedVerticalChartContext<TData, TCategorical, TNumerical, TComponents> = {
  AreaChart: ChartComponent<TData>;
  BarChart: ChartComponent<TData>;
  LineChart: ChartComponent<TData>;
  ComposedChart: ChartComponent<TData>;
  ScatterChart: ChartComponent<TData>;
  FunnelChart: ChartComponent<TData>;
} & {
  [K in keyof TComponents]: K extends "XAxis"
    ? Component<XAxisProps<TData, TNumerical>>
    : K extends "YAxis"
      ? Component<YAxisProps<TData, TCategorical>>
      : K extends "ZAxis"
        ? Component<ZAxisProps<TData, TNumerical>>
        : K extends "Area"
          ? Component<AreaProps<TData, TNumerical>>
          : K extends "Bar"
            ? Component<BarProps<TData, TNumerical>>
            : K extends "Line"
              ? Component<LineProps<TData, TNumerical>>
              : K extends "Scatter"
                ? Component<ScatterProps<TData, TNumerical>>
                : K extends "Funnel"
                  ? Component<FunnelProps<TData, TNumerical>>
                  : K extends "Tooltip"
                    ? Component<
                        TooltipProps<Extract<TNumerical, ValueType>, Extract<keyof TData, NameType>>
                      >
                    : TComponents[K];
};

const createCartesianCharts = <TData,>(
  layout: "horizontal" | "vertical",
): {
  AreaChart: ChartComponent<TData>;
  BarChart: ChartComponent<TData>;
  LineChart: ChartComponent<TData>;
  ComposedChart: ChartComponent<TData>;
  ScatterChart: ChartComponent<TData>;
} => ({
  AreaChart: (props) => <OriginalAreaChart {...props} layout={layout} />,
  BarChart: (props) => <OriginalBarChart {...props} layout={layout} />,
  LineChart: (props) => <OriginalLineChart {...props} layout={layout} />,
  ComposedChart: (props) => <OriginalComposedChart {...props} layout={layout} />,
  ScatterChart: (props) => <OriginalScatterChart {...props} layout={layout} />,
});

export type NoFunnel<T> = "Funnel" extends keyof T
  ? never
  : "FunnelChart" extends keyof T
    ? never
    : T;

/**
 * Creates a typed context for horizontal Cartesian charts. Curries the chart
 * definition to statically bind `layout="horizontal"`. Rejects strictly vertical
 * components (`Funnel`, `FunnelChart`) at compile time.
 *
 * @since 3.8
 */
export function createHorizontalChart<TData, TCategorical = string, TNumerical = number>(): <
  TComponents extends Record<string, unknown>,
>(
  components: NoFunnel<TComponents>,
) => TypedHorizontalChartContext<TData, TCategorical, TNumerical, TComponents>;
export function createHorizontalChart<TData>() {
  return <TComponents extends Record<string, unknown>>(
    components: NoFunnel<TComponents>,
  ): object => ({
    ...createCartesianCharts<TData>("horizontal"),
    ...components,
  });
}

/**
 * Creates a typed context for vertical Cartesian charts. Curries the chart
 * definition to statically bind `layout="vertical"`. Natively supports strictly
 * vertical components like `Funnel` and `FunnelChart`.
 *
 * @since 3.8
 */
export function createVerticalChart<TData, TCategorical = string, TNumerical = number>(): <
  TComponents extends Record<string, unknown>,
>(
  components: TComponents,
) => TypedVerticalChartContext<TData, TCategorical, TNumerical, TComponents>;
export function createVerticalChart<TData>() {
  return <TComponents extends Record<string, unknown>>(components: TComponents): object => ({
    ...createCartesianCharts<TData>("vertical"),
    FunnelChart: (props: Omit<CartesianChartProps<TData>, "layout">) => (
      <OriginalFunnelChart {...props} layout="vertical" />
    ),
    ...components,
  });
}
