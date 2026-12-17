// Ported from recharts 3.11.3 test/shape/Rectangle.animation.spec.tsx. `prime` toggles a signal instead
// of clicking a button.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/testing-library";
import { trim } from "../helper/trim";
import { assertNotNull } from "../helper/assertNotNull";
import { inSequence, progressSteps } from "../helper/inSequence";
import { Rectangle, Surface } from "../../src";
import { AnimationControllerProvider } from "../../src/animation/useAnimationController";
import {
  MockControllerAnimationManager,
  type MockAnimationManager,
} from "../animation/mockControllerAnimationManager";

// jsdom creates SVG elements as generic `SVGElement` (no `SVGPathElement` class,
// no `getTotalLength`), so mock the method on `SVGElement.prototype` (the port
// equivalent of upstream's mockGetTotalLength(1234) helper).
type WithTotalLength = { getTotalLength?: () => number };

function getFirstRect(container: Element): Element {
  const rects = container.querySelectorAll(".recharts-rectangle");
  expect(rects).toHaveLength(1);
  const rect = rects[0];
  assertNotNull(rect);
  return rect;
}

function getRectPath(container: Element): string | null | undefined {
  assertNotNull(container);
  const rect = getFirstRect(container);
  expect(rect).toHaveAttribute("d");
  return trim(rect.getAttribute("d"));
}

function getStyle(container: Element): string | null {
  assertNotNull(container);
  const rect = getFirstRect(container);
  expect(rect).toHaveAttribute("style");
  return rect.getAttribute("style");
}

const expectedPathBeforeWidthChange =
  "M 50,54 A 4,4,0,0,1,54,50 L 126,50 A 4,4,0,0,1,130,54 L 130,146 A 4,4,0,0,1,126,150 L 54,150 A 4,4,0,0,1,50,146 Z";

const expectedPathAfterWidthChange =
  "M 50,54 A 4,4,0,0,1,54,50 L 146,50 A 4,4,0,0,1,150,54 L 150,146 A 4,4,0,0,1,146,150 L 54,150 A 4,4,0,0,1,50,146 Z";

async function expectPathDoesNotAnimate(
  container: HTMLElement,
  animationManager: MockAnimationManager,
): Promise<void> {
  const initialPath = getRectPath(container);
  expect(initialPath).toBe(expectedPathBeforeWidthChange);
  expect(getRectPath(container)).toBe(initialPath);

  await animationManager.setAnimationProgress(0.1);
  flush();
  expect(getRectPath(container)).toBe(initialPath);

  await animationManager.setAnimationProgress(0.5);
  flush();
  expect(getRectPath(container)).toBe(initialPath);

  await animationManager.setAnimationProgress(1);
  flush();
  expect(getRectPath(container)).toBe(initialPath);
}

async function expectAnimatedPath(
  container: HTMLElement,
  animationManager: MockAnimationManager,
): Promise<ReadonlyArray<string | null | undefined>> {
  const initialPath = getRectPath(container);
  assertNotNull(initialPath);

  const allPaths: Array<string | null | undefined> = [];
  allPaths.push(initialPath);

  await inSequence(progressSteps(0.1, 0.3, 1 + Number.EPSILON), async (progress) => {
    await animationManager.setAnimationProgress(progress);
    flush();
    const currentPath = getRectPath(container);
    assertNotNull(currentPath);
    allPaths.push(currentPath);
  });

  await animationManager.completeAnimation();
  flush();
  const finalPath = getRectPath(container);
  expect(allPaths[allPaths.length - 1]).toEqual(finalPath);

  return allPaths;
}

function expectNoStrokeDasharray(container: Element): void {
  const rect = getFirstRect(container);
  const style = rect.getAttribute("style");
  expect(style).toBe(null);
}

async function expectAnimatedStrokeDasharray(
  container: HTMLElement,
  animationManager: MockAnimationManager,
): Promise<ReadonlyArray<string | null>> {
  const initialStyle = getStyle(container);

  const allStyles: Array<string | null> = [];
  allStyles.push(initialStyle);

  await animationManager.setAnimationProgress(0.1);
  flush();
  const currentStyle = getStyle(container);
  allStyles.push(currentStyle);

  return allStyles;
}

type RectangleParams = {
  isAnimationActive: boolean;
  isUpdateAnimationActive: boolean;
};

type RenderedTestCase = {
  container: HTMLElement;
  animationManager: MockAnimationManager;
  prime: () => Promise<void>;
};

function rectangleTestCase(params: RectangleParams): () => RenderedTestCase {
  return (): RenderedTestCase => {
    const manager = new MockControllerAnimationManager("rectangle-");
    const [width, setWidth] = createSignal(80);
    const { container } = render(() => (
      <AnimationControllerProvider value={manager.factory}>
        <Surface width={400} height={400}>
          <Rectangle
            x={50}
            y={50}
            width={width()}
            height={100}
            radius={4}
            fill="#ff7300"
            isAnimationActive={params.isAnimationActive}
            isUpdateAnimationActive={params.isUpdateAnimationActive}
          />
        </Surface>
      </AnimationControllerProvider>
    ));
    flush();

    const prime = async (): Promise<void> => {
      setWidth((w) => (w === 100 ? 80 : 100));
      flush();
    };

    return { container: container, animationManager: manager, prime };
  };
}

describe("Rectangle animation", () => {
  let original: (() => number) | undefined;
  beforeAll(() => {
    const proto = SVGElement.prototype as WithTotalLength;
    original = proto.getTotalLength;
    proto.getTotalLength = (): number => 1234;
  });
  afterAll(() => {
    const proto = SVGElement.prototype as WithTotalLength;
    proto.getTotalLength = original;
  });

  describe.each([{ isAnimationActive: false, isUpdateAnimationActive: false }])(
    "isAnimationActive=$isAnimationActive, isUpdateAnimationActive=$isUpdateAnimationActive",
    (params) => {
      const renderTestCase = rectangleTestCase(params);

      describe("initial render", () => {
        it("should render the rectangle without initial animation", () => {
          const { animationManager } = renderTestCase();
          expect(animationManager.isAnimating()).toBe(false);
        });

        it("should render rectangle path without initial animation", () => {
          const { container } = renderTestCase();
          expect(getRectPath(container)).toBe(expectedPathBeforeWidthChange);
        });

        it("should not add stroke-dasharray style", () => {
          const { container } = renderTestCase();
          expectNoStrokeDasharray(container);
        });
      });

      describe("when width changes", () => {
        it("should not animate anything", async () => {
          const { animationManager, prime } = renderTestCase();
          await prime();
          expect(animationManager.isAnimating()).toBe(false);
        });

        it("should change the rectangle path immediately", async () => {
          const { container, prime } = renderTestCase();
          await prime();
          expect(getRectPath(container)).toBe(expectedPathAfterWidthChange);
        });

        it("should not add stroke-dasharray style", async () => {
          const { container, prime } = renderTestCase();
          await prime();
          expectNoStrokeDasharray(container);
        });
      });
    },
  );

  describe.each([{ isAnimationActive: false, isUpdateAnimationActive: true }])(
    "isAnimationActive=$isAnimationActive, isUpdateAnimationActive=$isUpdateAnimationActive",
    (params) => {
      const renderTestCase = rectangleTestCase(params);

      describe("initial render", () => {
        // fails because the Rectangle does activate the animation manager but doesn't animate anything
        it.fails("should render the rectangle without animation", () => {
          const { animationManager } = renderTestCase();
          expect(animationManager.isAnimating()).toBe(false);
        });

        it("should render rectangle path, and do not change the path during the animation", async () => {
          const { container, animationManager } = renderTestCase();
          return expectPathDoesNotAnimate(container, animationManager);
        });

        it("should not animate stroke-dasharray property", () => {
          const { container } = renderTestCase();
          expect(getStyle(container)).toEqual("stroke-dasharray: 1234px 1234px;");
        });
      });

      describe("when width changes", () => {
        it("should animate", async () => {
          const { animationManager, prime } = renderTestCase();
          await prime();
          expect(animationManager.isAnimating()).toBe(true);
        });

        it("should animate the rectangle path", async () => {
          const { container, animationManager, prime } = renderTestCase();
          await prime();
          expect(await expectAnimatedPath(container, animationManager)).toEqual([
            "M 50,54 A 4,4,0,0,1,54,50 L 126,50 A 4,4,0,0,1,130,54 L 130,146 A 4,4,0,0,1,126,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 127.8959,50 A 4,4,0,0,1,131.8959,54 L 131.8959,146 A 4,4,0,0,1,127.8959,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 139.6508,50 A 4,4,0,0,1,143.6508,54 L 143.6508,146 A 4,4,0,0,1,139.6508,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 144.8153,50 A 4,4,0,0,1,148.8153,54 L 148.8153,146 A 4,4,0,0,1,144.8153,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 146,50 A 4,4,0,0,1,150,54 L 150,146 A 4,4,0,0,1,146,150 L 54,150 A 4,4,0,0,1,50,146 Z",
          ]);
        });

        it("should not animate stroke-dasharray property", async () => {
          const { container, prime } = renderTestCase();
          await prime();
          expect(getStyle(container)).toEqual("stroke-dasharray: 1234px 1234px;");
        });
      });
    },
  );

  describe.each([{ isAnimationActive: true, isUpdateAnimationActive: false }])(
    "isAnimationActive=$isAnimationActive, isUpdateAnimationActive=$isUpdateAnimationActive",
    (params) => {
      const renderTestCase = rectangleTestCase(params);

      describe("initial render", () => {
        it("should render the rectangle without animation", () => {
          const { animationManager } = renderTestCase();
          // this is weird - the isAnimationActive is true! but there is no animation
          expect(animationManager.isAnimating()).toBe(false);
        });

        it("should render rectangle path without initial animation", () => {
          const { container } = renderTestCase();
          expect(getRectPath(container)).toBe(expectedPathBeforeWidthChange);
        });

        it("should not add stroke-dasharray style", () => {
          const { container } = renderTestCase();
          expectNoStrokeDasharray(container);
        });
      });

      describe("when width changes", () => {
        it("should not animate anything", async () => {
          const { animationManager, prime } = renderTestCase();
          await prime();
          expect(animationManager.isAnimating()).toBe(false);
        });

        it("should change the rectangle path immediately", async () => {
          const { container, prime } = renderTestCase();
          await prime();
          expect(getRectPath(container)).toBe(expectedPathAfterWidthChange);
        });

        it("should not add stroke-dasharray style", async () => {
          const { container, prime } = renderTestCase();
          await prime();
          expectNoStrokeDasharray(container);
        });
      });
    },
  );

  describe.each([{ isAnimationActive: true, isUpdateAnimationActive: true }])(
    "isAnimationActive=$isAnimationActive, isUpdateAnimationActive=$isUpdateAnimationActive",
    (params) => {
      const renderTestCase = rectangleTestCase(params);

      describe("initial render", () => {
        it("should render the rectangle with animation", () => {
          const { animationManager } = renderTestCase();
          expect(animationManager.isAnimating()).toBe(true);
        });

        it("should render rectangle path, and do not change the path during the animation", async () => {
          const { container, animationManager } = renderTestCase();
          await expectPathDoesNotAnimate(container, animationManager);
        });

        it("should animate stroke-dasharray", async () => {
          const { container, animationManager } = renderTestCase();
          expect(await expectAnimatedStrokeDasharray(container, animationManager)).toEqual([
            "stroke-dasharray: 0px 1234px;",
            "stroke-dasharray: 1234px 1234px; transition: stroke-dasharray 1500ms;",
          ]);
        });
      });

      describe("when width changes", () => {
        it("should animate", async () => {
          const { animationManager, prime } = renderTestCase();
          await prime();
          expect(animationManager.isAnimating()).toBe(true);
        });

        it("should animate the rectangle path", async () => {
          const { container, animationManager, prime } = renderTestCase();
          await prime();
          // animation when the rectangle width increases
          expect(await expectAnimatedPath(container, animationManager)).toEqual([
            "M 50,54 A 4,4,0,0,1,54,50 L 126,50 A 4,4,0,0,1,130,54 L 130,146 A 4,4,0,0,1,126,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 127.8959,50 A 4,4,0,0,1,131.8959,54 L 131.8959,146 A 4,4,0,0,1,127.8959,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 139.6508,50 A 4,4,0,0,1,143.6508,54 L 143.6508,146 A 4,4,0,0,1,139.6508,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 144.8153,50 A 4,4,0,0,1,148.8153,54 L 148.8153,146 A 4,4,0,0,1,144.8153,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 146,50 A 4,4,0,0,1,150,54 L 150,146 A 4,4,0,0,1,146,150 L 54,150 A 4,4,0,0,1,50,146 Z",
          ]);
          await prime();
          // animation when the rectangle width decreases
          expect(await expectAnimatedPath(container, animationManager)).toEqual([
            "M 50,54 A 4,4,0,0,1,54,50 L 146,50 A 4,4,0,0,1,150,54 L 150,146 A 4,4,0,0,1,146,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 144.1041,50 A 4,4,0,0,1,148.1041,54 L 148.1041,146 A 4,4,0,0,1,144.1041,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 132.3492,50 A 4,4,0,0,1,136.3492,54 L 136.3492,146 A 4,4,0,0,1,132.3492,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 127.1847,50 A 4,4,0,0,1,131.1847,54 L 131.1847,146 A 4,4,0,0,1,127.1847,150 L 54,150 A 4,4,0,0,1,50,146 Z",
            "M 50,54 A 4,4,0,0,1,54,50 L 126,50 A 4,4,0,0,1,130,54 L 130,146 A 4,4,0,0,1,126,150 L 54,150 A 4,4,0,0,1,50,146 Z",
          ]);
        });

        it("should keep the same element for the whole animation", async () => {
          const { container, animationManager, prime } = renderTestCase();
          await prime();
          const rect = getFirstRect(container);
          await animationManager.setAnimationProgress(0.5);
          flush();
          expect(getFirstRect(container)).toBe(rect);
          await animationManager.completeAnimation();
          flush();
          expect(getFirstRect(container)).toBe(rect);
        });

        it("should animate stroke-dasharray", async () => {
          const { container, animationManager, prime } = renderTestCase();
          await prime();
          expect(await expectAnimatedStrokeDasharray(container, animationManager)).toEqual([
            "stroke-dasharray: 0px 1234px;",
            "stroke-dasharray: 1234px 1234px; transition: stroke-dasharray 1500ms;",
          ]);
        });
      });
    },
  );

  describe("when the height changes to zero", () => {
    function renderHeightTestCase(params: {
      startHeight: number;
      isUpdateAnimationActive: boolean;
    }) {
      const animationManager = new MockControllerAnimationManager("rectangle-");
      const [height, setHeight] = createSignal(params.startHeight);
      const { container } = render(() => (
        <AnimationControllerProvider value={animationManager.factory}>
          <Surface width={400} height={400}>
            <Rectangle
              x={50}
              y={50}
              width={80}
              height={height()}
              radius={0}
              fill="#ff7300"
              isAnimationActive
              isUpdateAnimationActive={params.isUpdateAnimationActive}
            />
          </Surface>
        </AnimationControllerProvider>
      ));
      flush();
      const prime = (): void => {
        setHeight((h) => (h === 0 ? 100 : 0));
        flush();
      };
      return { container, animationManager, prime };
    }

    function countRectangles(container: Element): number {
      return container.querySelectorAll(".recharts-rectangle").length;
    }

    /*
     * The test case renders with radius={0}, so the path is always
     * "M 50,50 h 80 v {height} h -80 Z" and the height is the argument of the v command.
     */
    function getRectHeight(container: Element): number {
      const path = getRectPath(container);
      assertNotNull(path);
      const match = /v ([\d.-]+)/.exec(path);
      assertNotNull(match);
      return Number(match[1]);
    }

    it("should keep the rectangle rendered so that it can animate out", () => {
      const { container, prime } = renderHeightTestCase({
        startHeight: 100,
        isUpdateAnimationActive: true,
      });
      expect(countRectangles(container)).toBe(1);

      prime();
      expect(countRectangles(container)).toBe(1);
    });

    it("should shrink the height through the animation and unmount the rectangle at the end", async () => {
      const { container, animationManager, prime } = renderHeightTestCase({
        startHeight: 100,
        isUpdateAnimationActive: true,
      });
      expect(getRectHeight(container)).toBe(100);

      prime();

      const heights: Array<number> = [getRectHeight(container)];
      await inSequence([0.25, 0.5, 0.75], async (progress) => {
        await animationManager.setAnimationProgress(progress);
        flush();
        heights.push(getRectHeight(container));
      });

      // the rectangle shrinks frame by frame instead of snapping straight to zero
      const [firstHeight, ...laterHeights] = heights;
      expect(firstHeight).toBe(100);
      laterHeights.forEach((currentHeight, index) => {
        expect(currentHeight).toBeLessThan(heights[index] ?? NaN);
        expect(currentHeight).toBeGreaterThanOrEqual(0);
      });
      expect(countRectangles(container)).toBe(1);

      // and it is gone once the animation is over
      await animationManager.completeAnimation();
      flush();
      expect(countRectangles(container)).toBe(0);
    });

    it("should remove the rectangle immediately when isUpdateAnimationActive is false", () => {
      const { container, prime } = renderHeightTestCase({
        startHeight: 100,
        isUpdateAnimationActive: false,
      });
      expect(countRectangles(container)).toBe(1);

      prime();
      expect(countRectangles(container)).toBe(0);
    });

    it("should render nothing when the height is zero on the initial render", () => {
      const { container } = renderHeightTestCase({ startHeight: 0, isUpdateAnimationActive: true });
      expect(countRectangles(container)).toBe(0);
    });

    it("should grow again when the height changes back during the exit animation (Solid)", async () => {
      const { container, animationManager, prime } = renderHeightTestCase({
        startHeight: 100,
        isUpdateAnimationActive: true,
      });
      prime();
      await animationManager.setAnimationProgress(0.5);
      flush();
      prime();
      await animationManager.completeAnimation();
      flush();
      expect(getRectHeight(container)).toBe(100);
    });
  });
});

// Not in the recharts spec: recharts measures the path length once, in a mount-only effect
// (src/shape/Rectangle.tsx:208-220), so a rectangle that changes its size keeps the first length.
describe("Rectangle path length", () => {
  let original: (() => number) | undefined;
  beforeAll(() => {
    const proto = SVGElement.prototype as WithTotalLength & {
      getAttribute(name: string): string | null;
    };
    original = proto.getTotalLength;
    // A length that follows the path: 1000 for the first width, 2000 for the second.
    (proto as WithTotalLength).getTotalLength = function (this: Element): number {
      return this.getAttribute("d")?.includes("L 126,50") === true ? 1000 : 2000;
    };
  });
  afterAll(() => {
    const proto = SVGElement.prototype as WithTotalLength;
    proto.getTotalLength = original;
  });

  it("keeps the length measured on mount when the size changes", async () => {
    const { container, animationManager, prime } = rectangleTestCase({
      isAnimationActive: false,
      isUpdateAnimationActive: true,
    })();
    expect(getStyle(container)).toEqual("stroke-dasharray: 1000px 1000px;");
    await prime();
    await animationManager.completeAnimation();
    flush();
    expect(getRectPath(container)).toBe(expectedPathAfterWidthChange);
    expect(getStyle(container)).toEqual("stroke-dasharray: 1000px 1000px;");
    // Changing the size again, from the second width.
    await prime();
    await animationManager.completeAnimation();
    flush();
    expect(getRectPath(container)).toBe(expectedPathBeforeWidthChange);
    expect(getStyle(container)).toEqual("stroke-dasharray: 1000px 1000px;");
  });
});
