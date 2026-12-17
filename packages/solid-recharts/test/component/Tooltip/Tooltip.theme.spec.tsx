// Ported from recharts 3.11.3 test/component/Tooltip/Tooltip.theme.spec.tsx.
import { createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, it } from "vitest";
import { rechartsTestRender } from "../../helper/rechartsTestRender";
import { Area, AreaChart, RechartsTheme, RechartsThemeProvider, Tooltip } from "../../../src";
import { assertNotNull } from "../../helper/assertNotNull";

const mockData = [
  { name: "Page A", uv: 400, pv: 2400 },
  { name: "Page B", uv: 300, pv: 4567 },
  { name: "Page C", uv: 300, pv: 1398 },
];

const MyChart = (props: { children?: JSX.Element }) => (
  <AreaChart width={400} height={400} data={mockData}>
    <Area dataKey="uv" id="uv" />
    {props.children}
  </AreaChart>
);

describe("Tooltip theme", () => {
  it("preserves legacy styles without a provider", () => {
    const { container } = rechartsTestRender(() => (
      <MyChart>
        <Tooltip defaultIndex={0} />
      </MyChart>
    ));

    const content = container.querySelector<HTMLElement>(".recharts-default-tooltip");
    assertNotNull(content);
    expect(content).toHaveStyle({
      margin: "0px",
      padding: "10px",
      backgroundColor: "rgb(255, 255, 255)",
      border: "1px solid rgb(204, 204, 204)",
      whiteSpace: "nowrap",
    });

    const item = container.querySelector<HTMLElement>(".recharts-tooltip-item");
    assertNotNull(item);
    expect(item).toHaveStyle({
      display: "block",
      paddingTop: "4px",
      paddingBottom: "4px",
      color: "rgb(49, 130, 189)",
    });

    const label = container.querySelector<HTMLElement>(".recharts-tooltip-label");
    assertNotNull(label);
    expect(label).toHaveStyle({ margin: "0px" });
  });

  it("does not reintroduce legacy styles when a provider omits the tooltip slice", () => {
    const { container } = rechartsTestRender(() => (
      <RechartsThemeProvider value={{ graphicalItems: [] }}>
        <MyChart>
          <Tooltip defaultIndex={0} />
        </MyChart>
      </RechartsThemeProvider>
    ));

    const content = container.querySelector<HTMLElement>(".recharts-default-tooltip");
    assertNotNull(content);
    expect(content).not.toHaveStyle({
      margin: "0px",
      padding: "10px",
      backgroundColor: "rgb(255, 255, 255)",
      border: "1px solid rgb(204, 204, 204)",
      whiteSpace: "nowrap",
    });

    const item = container.querySelector<HTMLElement>(".recharts-tooltip-item");
    assertNotNull(item);
    expect(item).not.toHaveStyle({ display: "block", paddingTop: "4px", paddingBottom: "4px" });
  });

  it("applies tooltip and typography theme styles to every rendered surface", () => {
    const { container } = rechartsTestRender(() => (
      <RechartsThemeProvider
        value={{
          graphicalItems: [],
          typography: { "font-family": "monospace", color: "purple" },
          tooltip: {
            contentStyle: { "background-color": "gold", "border-color": "green", padding: "25px" },
            itemStyle: { "font-size": "18px", "font-weight": "bold" },
            labelStyle: { "font-style": "italic" },
          },
        }}
      >
        <MyChart>
          <Tooltip defaultIndex={0} />
        </MyChart>
      </RechartsThemeProvider>
    ));

    const content = container.querySelector<HTMLElement>(".recharts-default-tooltip");
    assertNotNull(content);
    expect(content.style.backgroundColor).toBe("gold");
    expect(content.style.borderColor).toBe("green");
    expect(content.style.padding).toBe("25px");
    expect(content.style.fontFamily).toBe("monospace");
    expect(content.style.color).toBe("purple");

    const item = container.querySelector<HTMLElement>(".recharts-tooltip-item");
    assertNotNull(item);
    expect(item).toHaveStyle({
      fontFamily: "monospace",
      color: "rgb(128, 0, 128)",
      fontSize: "18px",
      fontWeight: "700",
    });

    const label = container.querySelector<HTMLElement>(".recharts-tooltip-label");
    assertNotNull(label);
    expect(label).toHaveStyle({
      fontFamily: "monospace",
      color: "rgb(128, 0, 128)",
      fontStyle: "italic",
    });
  });

  it("prefers explicit styles while retaining non-conflicting themed fields", () => {
    const { container } = rechartsTestRender(() => (
      <RechartsThemeProvider
        value={{
          graphicalItems: [],
          tooltip: {
            contentStyle: { "background-color": "red", "border-color": "blue", padding: "10px" },
            itemStyle: { "font-size": "18px", "font-weight": "bold" },
            labelStyle: { color: "red", "font-style": "italic", "font-size": "16px" },
          },
        }}
      >
        <MyChart>
          <Tooltip
            contentStyle={{
              "background-color": "orange",
              "border-color": "brown",
              "border-radius": "12px",
            }}
            itemStyle={{ "font-size": "12px", "font-style": "italic" }}
            labelStyle={{ color: "green", "font-weight": "bold" }}
            defaultIndex={0}
          />
        </MyChart>
      </RechartsThemeProvider>
    ));

    const content = container.querySelector<HTMLElement>(".recharts-default-tooltip");
    assertNotNull(content);
    expect(content).toHaveStyle({
      backgroundColor: "rgb(255, 165, 0)",
      borderColor: "rgb(165, 42, 42)",
      padding: "10px",
      borderRadius: "12px",
    });

    const item = container.querySelector<HTMLElement>(".recharts-tooltip-item");
    assertNotNull(item);
    expect(item).toHaveStyle({
      fontSize: "12px",
      fontWeight: "700",
      fontStyle: "italic",
    });

    const label = container.querySelector<HTMLElement>(".recharts-tooltip-label");
    assertNotNull(label);
    expect(label).toHaveStyle({
      color: "rgb(0, 128, 0)",
      fontSize: "16px",
      fontWeight: "700",
      fontStyle: "italic",
    });
  });

  it("restyles an open tooltip when the theme changes at runtime", () => {
    const [theme, setTheme] = createSignal<RechartsTheme | undefined>({
      graphicalItems: [],
      tooltip: { contentStyle: { "background-color": "gold" }, labelStyle: { color: "red" } },
    });
    const ThemedChart = () => (
      <RechartsThemeProvider value={theme()}>
        <MyChart>
          <Tooltip defaultIndex={0} />
        </MyChart>
      </RechartsThemeProvider>
    );
    const { container } = rechartsTestRender(() => <ThemedChart />);
    const content = container.querySelector<HTMLElement>(".recharts-default-tooltip");
    const label = container.querySelector<HTMLElement>(".recharts-tooltip-label");
    assertNotNull(content);
    assertNotNull(label);
    expect(content.style.backgroundColor).toBe("gold");

    setTheme({
      graphicalItems: [],
      tooltip: { contentStyle: { "background-color": "black" }, labelStyle: { color: "white" } },
    });
    flush();
    expect(container.querySelector(".recharts-default-tooltip")).toBe(content);
    expect(content.style.backgroundColor).toBe("black");
    expect(label.style.color).toBe("white");

    setTheme(undefined);
    flush();
    expect(content.style.backgroundColor).toBe("rgb(255, 255, 255)");
  });
});
