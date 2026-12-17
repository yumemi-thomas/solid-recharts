/**
 * @fileOverview Trapezoid
 *
 * Ported from recharts 3.8.1 src/shape/Trapezoid.tsx (commit 7a23854).
 * Pure `getTrapezoidPath` copied verbatim. Solid deviations: `className` →
 * `class` (Omit the wide SVG `class`); destructuring defaults → `?? default`;
 * `clsx` → `class={[...]}`; `return null` → `<Show>`.
 *
 * The update-animation path (`isUpdateAnimationActive`) is WIRED, mirroring the
 * Rectangle port: JavascriptAnimate keyed on a geometry animationId, per-frame
 * geometry interpolation from the last drawn frame, and the strokeDasharray
 * fade-in driven by a CSS transition. It defaults to false, so the common path
 * stays the static shape.
 */
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createEffect, createMemo, createSignal, Show, omit, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { RechartsFill } from "../fill/RechartsFill";
import { getShapeBounds, useShapeFill } from "../fill/fillDefinitions";
import type { AnimationDuration } from "../util/types";
import type { EasingInput } from "../animation/easing";
import {
  svgPropertiesAndEvents,
  svgPropertiesAndEventsOfProps,
} from "../util/svgPropertiesAndEvents";
import { roundTemplateLiteral } from "../util/round";
import { interpolate } from "../util/DataUtils";
import { useAnimationId } from "../util/useAnimationId";
import { getTransitionVal } from "../animation/util";
import { JavascriptAnimate } from "../animation/JavascriptAnimate";

const getTrapezoidPath = (
  x: number,
  y: number,
  upperWidth: number,
  lowerWidth: number,
  height: number,
): string => {
  const widthGap = upperWidth - lowerWidth;
  let path;
  path = roundTemplateLiteral`M ${x},${y}`;
  path += roundTemplateLiteral`L ${x + upperWidth},${y}`;
  path += roundTemplateLiteral`L ${x + upperWidth - widthGap / 2},${y + height}`;
  path += roundTemplateLiteral`L ${x + upperWidth - widthGap / 2 - lowerWidth},${y + height}`;
  path += roundTemplateLiteral`L ${x},${y} Z`;
  return path;
};

interface TrapezoidOwnProps {
  /**
   * The fill of the trapezoid. Either a color string, or a {@link RechartsFill} object with an SVG definition,
   * such as a pattern or a gradient. Recharts renders the definition with a unique ID.
   * Set the `color` of the fill object: there is no theme color to fall back to.
   *
   * @since 3.11
   * @example <Trapezoid fill={{ color: "blue", definition: pattern(patterns.diagonal) }} />
   */
  fill?: string | RechartsFill;
  class?: string;
  /** Rides through to the <path> as a bare `name` attribute (React's SVGProps
   * accepts it; Solid's PathSVGAttributes doesn't, so it's declared here). */
  name?: string | number;
  /** The x-coordinate of top left point of the trapezoid. @default 0 */
  x?: number;
  /** The y-coordinate of top left point of the trapezoid. @default 0 */
  y?: number;
  /** Width of the upper horizontal side of the trapezoid in pixels. @default 0 */
  upperWidth?: number;
  /** Width of the lower horizontal side of the trapezoid in pixels. @default 0 */
  lowerWidth?: number;
  /** Height of the trapezoid in pixels. @default 0 */
  height?: number;
  /** If true, the trapezoid updates and renders with a gradual fade-in animation. @default false */
  isUpdateAnimationActive?: boolean;
  animationBegin?: number;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
}

export type TrapezoidProps = Omit<
  CamelSvgProps<JSX.PathSVGAttributes<SVGPathElement>>,
  "class" | "fill"
> &
  TrapezoidOwnProps;

export const Trapezoid = (props: TrapezoidProps): JSX.Element => {
  const x = (): number => props.x ?? 0;
  const y = (): number => props.y ?? 0;
  const upperWidth = (): number => props.upperWidth ?? 0;
  const lowerWidth = (): number => props.lowerWidth ?? 0;
  const height = (): number => props.height ?? 0;

  const geometry = () => ({
    x: x(),
    y: y(),
    upperWidth: upperWidth(),
    lowerWidth: lowerWidth(),
    height: height(),
  });

  const valid = (): boolean =>
    !(
      x() !== +x() ||
      y() !== +y() ||
      upperWidth() !== +upperWidth() ||
      lowerWidth() !== +lowerWidth() ||
      height() !== +height() ||
      (upperWidth() === 0 && lowerWidth() === 0) ||
      height() === 0
    );

  const isUpdateAnimationActive = (): boolean => props.isUpdateAnimationActive ?? false;
  const animationDuration = (): AnimationDuration => props.animationDuration ?? 1500;
  const animationEasing = (): EasingInput => props.animationEasing ?? "ease";
  const animationBegin = (): number => props.animationBegin ?? 0;

  const layerClass = (): Array<string | undefined> => ["recharts-trapezoid", props.class];

  // Animation (update path) state: a ref to read the path length + prev-value
  // closures the animation interpolates from. The ref only captures the element
  // (refs fire before the dynamic `d` lands, where getTotalLength() is 0/throws);
  // the measurement runs once the attributes are in place.
  let pathEl: SVGPathElement | undefined;
  const [totalLength, setTotalLength] = createSignal(-1);
  const measurePath = (el: SVGPathElement): void => {
    pathEl = el;
  };
  // Measured once, after mount, as recharts does (a mount-only effect): a later change of the geometry
  // keeps the first length, and a path that was not drawn at mount is never measured.
  createEffect(
    () => undefined,
    () => {
      if (pathEl?.getTotalLength == null) {
        return;
      }
      let len = 0;
      try {
        len = pathEl.getTotalLength();
      } catch {
        return; // getTotalLength can throw on detached/empty paths.
      }
      if (len) {
        setTotalLength(len);
      }
    },
  );

  const animationId = useAnimationId(geometry, "trapezoid-");

  // The geometry of the last drawn frame. A new animation starts from it.
  let previous = untrack(geometry);

  const animatedStyle = (t: number): JSX.CSSProperties => {
    const length = totalLength();
    const easing = animationEasing();
    const dashes: JSX.CSSProperties =
      t > 0
        ? {
            transition: getTransitionVal(
              ["strokeDasharray"],
              animationDuration(),
              typeof easing === "string" ? easing : "ease",
            ),
            "stroke-dasharray": `${length}px ${length}px`,
          }
        : { "stroke-dasharray": `0px ${length === -1 ? 1 : length}px` };
    // `props.style` may be a string in Solid JSX; only merge object styles.
    return typeof props.style === "object" && props.style != null
      ? { ...dashes, ...props.style }
      : dashes;
  };

  // Only the SVG, data and event keys of the props are read, once per change (F3).
  const restStatic = createMemo(() => svgPropertiesAndEventsOfProps(omit(props, "class")));
  const restAnimated = createMemo(() =>
    svgPropertiesAndEventsOfProps(omit(props, "class", "style")),
  );

  const fill = useShapeFill(
    () => props.fill,
    () =>
      getShapeBounds(Math.max(Math.abs(upperWidth()), Math.abs(lowerWidth())), Math.abs(height())),
  );

  const staticPath = (): JSX.Element => (
    <path
      {...{ ...restStatic(), ...svgPropertiesAndEvents({ fill: fill.paint() }) }}
      class={layerClass()}
      d={getTrapezoidPath(x(), y(), upperWidth(), lowerWidth(), height())}
    />
  );

  return (
    <>
      {fill.renderDefinition()}
      <Show when={valid()}>
        <g>
          <Show when={isUpdateAnimationActive()} fallback={staticPath()}>
            {/* Keyed on animationId: new geometry gives a new id, and that starts a new animation. */}
            <Show when={animationId()} keyed>
              {(animId) => {
                // The animation goes from the geometry that was on screen when it started.
                const target = untrack(geometry);
                const start = previous;
                return (
                  <JavascriptAnimate
                    animationId={animId}
                    canBegin={totalLength() > 0}
                    duration={animationDuration()}
                    easing={animationEasing()}
                    isActive={isUpdateAnimationActive()}
                    begin={animationBegin()}
                    renderStable={(time) => {
                      const path = createMemo(() => {
                        const t = time();
                        const current = {
                          x: interpolate(start.x, target.x, t),
                          y: interpolate(start.y, target.y, t),
                          upperWidth: interpolate(start.upperWidth, target.upperWidth, t),
                          lowerWidth: interpolate(start.lowerWidth, target.lowerWidth, t),
                          height: interpolate(start.height, target.height, t),
                        };
                        if (pathEl) {
                          previous = current;
                        }
                        return getTrapezoidPath(
                          current.x,
                          current.y,
                          current.upperWidth,
                          current.lowerWidth,
                          current.height,
                        );
                      });
                      return (
                        <path
                          {...{
                            ...restAnimated(),
                            ...svgPropertiesAndEvents({ fill: fill.paint() }),
                          }}
                          ref={measurePath}
                          class={layerClass()}
                          d={path()}
                          style={animatedStyle(time())}
                        />
                      );
                    }}
                  />
                );
              }}
            </Show>
          </Show>
        </g>
      </Show>
    </>
  );
};
