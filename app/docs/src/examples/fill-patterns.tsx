import {
  Bar,
  BarChart,
  CartesianGrid,
  gradients,
  Legend,
  linearGradient,
  pattern,
  patterns,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "solid-recharts";
import { pageStats } from "./data";

export const meta = {
  slug: "fill-patterns",
  title: "Pattern and gradient fills",
  category: "bar",
  description: "Built-in SVG patterns and gradients as fill objects, repeated in the legend.",
  tag: "pattern",
} as const;

// Outside of the component: a new definition redraws the fill.
const striped = { color: "#4338ca", definition: pattern(patterns.diagonal) };
const faded = { color: "#0f766e", definition: linearGradient(gradients.fadeDown) };

export default function FillPatterns() {
  return (
    <div class="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={pageStats}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="name" />
          <YAxis />
          <Tooltip />
          <Legend />
          <Bar dataKey="pv" fill={striped} />
          <Bar dataKey="uv" fill={faded} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
