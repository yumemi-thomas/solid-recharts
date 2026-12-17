import { test, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

// Real-browser check of the enter/leave events of chart items (jsdom has no native boundary events).
// recharts keeps a hovered item's element (ActiveShapeUtils.tsx:104-131, Pie.tsx:1000-1050) and gets
// onMouseEnter / onMouseLeave from React, which derives them from mouseover / mouseout
// (RechartsWrapper.tsx:298-306, 442; Pie.tsx:1044-1045; Bar.tsx). Chromium sends no native mouseleave to
// the ancestors of an element inserted under the pointer (an active bar moved to its zIndex layer, the
// active dot), so leaving the chart in one move from there must still report the leave. React dispatches
// the enters it derives from one `mouseover` from the outermost element inward, so the chart's
// onMouseEnter comes before the item's (RechartsWrapper.tsx:290-296, 441; captured from recharts 3.11.3:
// ["pie1:chart.enter","pie1:item.enter.A"]).

async function readEvents(page: Page): Promise<ReadonlyArray<string>> {
  return page.evaluate(() => {
    const log: unknown = Reflect.get(window, "__chartEvents");
    return Array.isArray(log) ? log.splice(0).map(String) : [];
  });
}

async function centerOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (box == null) {
    throw new Error("element has no box");
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function openEventsPage(page: Page): Promise<void> {
  await page.goto("/?chart=events");
  await page.waitForSelector("[data-testid=events-line] .recharts-line path.recharts-curve");
  await page.mouse.move(1270, 790);
  await readEvents(page);
}

test("a hovered Pie sector keeps its element, and leaving the chart in one move reports both leaves", async ({
  page,
}) => {
  await openEventsPage(page);
  const sector = page.locator("[data-testid=events-pie] path.recharts-sector").nth(1);
  const point = await centerOf(sector);
  await page.evaluate(() => {
    Reflect.set(
      window,
      "__hovered",
      document.querySelectorAll("[data-testid=events-pie] path.recharts-sector")[1],
    );
  });

  await page.mouse.move(point.x, point.y);
  await expect(page.locator("[data-testid=events-pie] .recharts-active-shape")).toHaveCount(1);
  const kept = await page.evaluate(() => {
    const hovered: unknown = Reflect.get(window, "__hovered");
    return hovered instanceof Element && hovered.isConnected && hovered.getAttribute("fill");
  });
  expect(kept).toBe("#ff7300");

  await page.mouse.move(1270, 790);
  await expect
    .poll(() => readEvents(page))
    .toEqual(["pie:chart.enter", "pie:item.enter", "pie:item.leave", "pie:chart.leave"]);
});

test("an active Bar moved to its zIndex layer reports one enter and one leave", async ({
  page,
}) => {
  await openEventsPage(page);
  const bar = page.locator("[data-testid=events-bar] .recharts-bar-rectangle path").nth(1);
  const point = await centerOf(bar);

  await page.mouse.move(point.x, point.y);
  await expect(page.locator("[data-testid=events-bar] .recharts-active-bar")).toHaveCount(1);
  await page.mouse.move(1270, 790);
  await expect
    .poll(() => readEvents(page))
    .toEqual(["bar:chart.enter", "bar:item.enter", "bar:item.leave", "bar:chart.leave"]);
});

test("leaving a LineChart in one move from its active dot reports the chart leave", async ({
  page,
}) => {
  await openEventsPage(page);
  const wrapper = page.locator("[data-testid=events-line] .recharts-wrapper");
  await wrapper.scrollIntoViewIfNeeded();
  const plot = await wrapper.boundingBox();
  if (plot == null) {
    throw new Error("chart has no box");
  }
  await page.mouse.move(plot.x + plot.width / 2, plot.y + plot.height / 2);
  const dot = page.locator("[data-testid=events-line] .recharts-active-dot circle");
  await expect(dot).toHaveCount(1);
  const point = await centerOf(dot);

  await page.mouse.move(point.x, point.y);
  await page.mouse.move(1270, 790);
  await expect.poll(() => readEvents(page)).toEqual(["line:chart.leave"]);
});

test("a touch that starts on a Pie sector reaches the chart until it ends", async ({ page }) => {
  await openEventsPage(page);
  const sector = page.locator("[data-testid=events-pie] path.recharts-sector").nth(1);
  const point = await centerOf(sector);
  const dispatchTouch = (type: "touchstart" | "touchend"): Promise<boolean> =>
    page.evaluate(
      ({ type, x, y }) => {
        const found: unknown = Reflect.get(window, "__touchTarget");
        const target = found instanceof Element ? found : document.elementFromPoint(x, y);
        if (target == null) {
          return false;
        }
        Reflect.set(window, "__touchTarget", target);
        const touch = new Touch({ identifier: 1, target, clientX: x, clientY: y });
        const touches = type === "touchend" ? [] : [touch];
        target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches,
            targetTouches: touches,
            changedTouches: [touch],
          }),
        );
        return target.isConnected;
      },
      { type, ...point },
    );

  expect(await dispatchTouch("touchstart")).toBe(true);
  // The touch makes the sector active, as the mouse events a browser emulates for it do.
  await page.mouse.move(point.x, point.y);
  await expect(page.locator("[data-testid=events-pie] .recharts-active-shape")).toHaveCount(1);
  expect(await dispatchTouch("touchend")).toBe(true);
  await expect.poll(() => readEvents(page)).toContain("pie:chart.touchend");
});
