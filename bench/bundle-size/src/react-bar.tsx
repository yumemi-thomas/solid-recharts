// Single-chart entry: the most common real-world usage — one responsive
// BarChart with axes, grid, tooltip, and legend.
import { createRoot } from "react-dom/client";
import {
  CartesianGrid,
  Legend,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { data } from "./data";

const App = () => (
  <div style={{ width: "600px", height: "300px" }}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Legend />
        <Bar dataKey="uv" fill="#8884d8" />
        <Bar dataKey="pv" fill="#82ca9d" />
      </BarChart>
    </ResponsiveContainer>
  </div>
);

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
