import { For } from "solid-js";
import {
  autoTheme,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  RechartsThemeProvider,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "solid-recharts";
import { pageStats } from "./data";

export const meta = {
  slug: "theme-auto",
  title: "Automatic theme",
  category: "bar",
  description: "One theme that follows the CSS color-scheme of the page, here light and dark.",
  tag: "RechartsThemeProvider",
} as const;

const schemes = ["light", "dark"] as const;

export default function ThemeAuto() {
  return (
    <RechartsThemeProvider value={autoTheme}>
      <div class="grid w-full gap-4 md:grid-cols-2">
        <For each={schemes}>
          {(scheme) => (
            <div
              class="h-[280px] rounded-md p-3"
              style={{ "color-scheme": scheme, background: autoTheme.pageBackground }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pageStats}>
                  <CartesianGrid />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="pv" />
                  <Bar dataKey="uv" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </For>
      </div>
    </RechartsThemeProvider>
  );
}
