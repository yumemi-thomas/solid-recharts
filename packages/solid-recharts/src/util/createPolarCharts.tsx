// Ported from recharts 3.8.1 src/util/createPolarCharts.tsx.
// Solid-native: React.ComponentType → `(props) => JSX.Element`; layout binding
// via `merge()`.
import type { JSX } from "@solidjs/web";
import { RadialBarChart as OriginalRadialBarChart } from "../chart/RadialBarChart";
import { RadarChart as OriginalRadarChart } from "../chart/RadarChart";
import { PieChart as OriginalPieChart } from "../chart/PieChart";
import type { PolarAngleAxisProps } from "../polar/PolarAngleAxis";
import type { PolarRadiusAxisProps } from "../polar/PolarRadiusAxis";
import type { RadialBarProps } from "../polar/RadialBar";
import type { RadarProps } from "../polar/Radar";
import type { PieProps } from "../polar/Pie";
import type { TooltipProps } from "../component/Tooltip";
import type { NameType, ValueType } from "../component/DefaultTooltipContent";
import type { PolarChartProps } from "./types";

type Component<P> = (props: P) => JSX.Element;
type ChartComponent<TData> = Component<Omit<PolarChartProps<TData>, "layout">>;

export type TypedCentricChartContext<TData, TCategorical, TNumerical, TComponents> = {
  RadarChart: ChartComponent<TData>;
} & Omit<
  {
    [K in keyof TComponents]: K extends "PolarAngleAxis"
      ? Component<PolarAngleAxisProps<TData, TCategorical>>
      : K extends "PolarRadiusAxis"
        ? Component<PolarRadiusAxisProps<TData, TNumerical>>
        : K extends "RadialBar"
          ? Component<RadialBarProps<TData, TNumerical>>
          : K extends "Radar"
            ? Component<RadarProps<TData, TNumerical>>
            : K extends "Pie"
              ? Component<PieProps<TData, TNumerical>>
              : K extends "Tooltip"
                ? Component<
                    TooltipProps<Extract<TNumerical, ValueType>, Extract<keyof TData, NameType>>
                  >
                : TComponents[K];
  },
  "RadialBar" | "RadialBarChart" | "Pie" | "PieChart"
>;

export type TypedRadialChartContext<TData, TCategorical, TNumerical, TComponents> = {
  RadialBarChart: ChartComponent<TData>;
  PieChart: ChartComponent<TData>;
} & Omit<
  {
    [K in keyof TComponents]: K extends "PolarAngleAxis"
      ? Component<PolarAngleAxisProps<TData, TNumerical>>
      : K extends "PolarRadiusAxis"
        ? Component<PolarRadiusAxisProps<TData, TCategorical>>
        : K extends "RadialBar"
          ? Component<RadialBarProps<TData, TNumerical>>
          : K extends "Radar"
            ? Component<RadarProps<TData, TNumerical>>
            : K extends "Pie"
              ? Component<PieProps<TData, TNumerical>>
              : K extends "Tooltip"
                ? Component<
                    TooltipProps<Extract<TNumerical, ValueType>, Extract<keyof TData, NameType>>
                  >
                : TComponents[K];
  },
  "Radar" | "RadarChart"
>;

export type NoRadial<T> = "RadialBar" extends keyof T
  ? never
  : "RadialBarChart" extends keyof T
    ? never
    : "Pie" extends keyof T
      ? never
      : "PieChart" extends keyof T
        ? never
        : T;

export type NoCentric<T> = "Radar" extends keyof T
  ? never
  : "RadarChart" extends keyof T
    ? never
    : T;

/**
 * Creates a typed context for centric Polar charts. Curries chart definitions to
 * strictly bind `layout="centric"`. Rejects radial-only elements (`RadialBar`,
 * `Pie`, etc.) at compile time.
 *
 * @since 3.8
 */
export function createCentricChart<TData, TCategorical = string, TNumerical = number>(): <
  TComponents extends Record<string, unknown>,
>(
  components: NoRadial<TComponents>,
) => TypedCentricChartContext<TData, TCategorical, TNumerical, TComponents>;
export function createCentricChart<TData>() {
  return <TComponents extends Record<string, unknown>>(
    components: NoRadial<TComponents>,
  ): object => ({
    RadarChart: (props: Omit<PolarChartProps<TData>, "layout">) => (
      <OriginalRadarChart {...props} layout="centric" />
    ),
    ...components,
  });
}

/**
 * Creates a typed context for radial Polar charts. Curries chart definitions to
 * strictly bind `layout="radial"`. Rejects centric-only elements (`Radar`,
 * `RadarChart`) at compile time.
 *
 * @since 3.8
 */
export function createRadialChart<TData, TCategorical = string, TNumerical = number>(): <
  TComponents extends Record<string, unknown>,
>(
  components: NoCentric<TComponents>,
) => TypedRadialChartContext<TData, TCategorical, TNumerical, TComponents>;
export function createRadialChart<TData>() {
  return <TComponents extends Record<string, unknown>>(
    components: NoCentric<TComponents>,
  ): object => ({
    RadialBarChart: (props: Omit<PolarChartProps<TData>, "layout">) => (
      <OriginalRadialBarChart {...props} layout="radial" />
    ),
    PieChart: (props: Omit<PolarChartProps<TData>, "layout">) => (
      <OriginalPieChart {...props} layout="radial" />
    ),
    ...components,
  });
}
