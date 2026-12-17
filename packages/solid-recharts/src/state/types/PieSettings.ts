// Ported from recharts 3.11.3 src/state/types/PieSettings.ts.
import { BasePolarGraphicalItemSettings } from "../graphicalItemsSlice";
import { DataKey, LegendType, TooltipType } from "../../util/types";

export interface PieSettings extends BasePolarGraphicalItemSettings {
  type: "pie";
  name: string | number | undefined;
  nameKey: DataKey<unknown> | undefined;
  tooltipType: TooltipType | undefined;

  legendType: LegendType;
  fill: string;

  cx: number | string;
  cy: number | string;
  startAngle: number;
  endAngle: number;
  paddingAngle: number;
  minAngle: number;
  innerRadius: number | string;
  outerRadius: number | string | ((element: unknown) => number | string);
  maxRadius: number | undefined;
  cornerRadius: number | string | undefined;
  /** SVG presentation props of the Pie (camelCase keys, without `id`). Every sector starts from them. */
  presentationProps: Record<string, unknown> | null;
}
