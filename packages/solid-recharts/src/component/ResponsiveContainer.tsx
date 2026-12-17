// Ported from recharts 3.11.3 src/component/ResponsiveContainer.tsx.
// Solid-native rewrite: React context/forwardRef/effects -> Solid context, ref
// prop, and two-arg createEffect. Prop deviation: className -> class.
import { Accessor, createContext, createEffect, createMemo, omit, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  calculateChartDimensions,
  defaultResponsiveContainerProps,
  getDefaultWidthAndHeight,
  getInnerDivStyle,
} from "./responsiveContainerUtils";
import { isNumber } from "../util/DataUtils";
import { warn } from "../util/LogUtils";
import type { Percent, Size } from "../util/types";
import { isPositiveNumber } from "../util/isWellBehavedNumber";
import { useElementSize } from "../util/useElementSize";

export interface Props extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "id" | "class" | "style" | "onResize"
> {
  aspect?: number;
  width?: Percent | number;
  height?: Percent | number;
  minWidth?: string | number;
  minHeight?: string | number;
  initialDimension?: {
    width: number;
    height: number;
  };
  maxHeight?: number;
  children: JSX.Element;
  debounce?: number;
  id?: string | number;
  class?: string | number;
  style?: JSX.CSSProperties;
  onResize?: (width: number, height: number) => void;
  ref?: HTMLDivElement | ((el: HTMLDivElement) => void);
  "data-testid"?: string;
}

export interface ResponsiveContainerCalculations {
  width: number;
  height: number;
}

const missingResponsiveContainerContext = (): Size | undefined => undefined;
const ResponsiveContainerContext = createContext<Accessor<Size | undefined>>(
  missingResponsiveContainerContext,
);

export const useResponsiveContainerContext = (): ResponsiveContainerCalculations | undefined => {
  const context = useContext(ResponsiveContainerContext);
  if (context === missingResponsiveContainerContext) {
    return undefined;
  }
  return {
    get width(): number {
      return context()?.width ?? 0;
    },
    get height(): number {
      return context()?.height ?? 0;
    },
  };
};

function isAcceptableSize(size: {
  width: number | undefined;
  height: number | undefined;
}): size is Size {
  return isPositiveNumber(size.width) && isPositiveNumber(size.height);
}

function ResponsiveContainerContextProvider(props: {
  children: JSX.Element;
  width: number | undefined;
  height: number | undefined;
}): JSX.Element {
  const size = createMemo<Size | undefined>(() => {
    const next = { width: props.width, height: props.height };
    return isAcceptableSize(next) ? next : undefined;
  });

  return (
    <ResponsiveContainerContext value={size}>
      {size() == null ? null : props.children}
    </ResponsiveContainerContext>
  );
}

function kebabCaseStyleName(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function cssValue(value: string | number | undefined): string | undefined {
  if (value == null) {
    return undefined;
  }
  if (value === 0) {
    return "0";
  }
  return typeof value === "number" ? `${value}px` : value;
}

/**
 * recharts renders `style={{ ...style, width, height, minWidth, minHeight, maxHeight }}`
 * (ResponsiveContainer.tsx:195): those keys always come from the props, and a prop that is
 * `undefined` drops the key from `style`.
 */
const SIZE_STYLE_KEYS: ReadonlySet<string> = new Set([
  "width",
  "height",
  "min-width",
  "min-height",
  "max-height",
]);

function styleObjectToString(style: JSX.CSSProperties | undefined): string {
  if (style == null) {
    return "";
  }
  return (
    Object.entries(style)
      .filter(
        (entry): entry is [string, string | number] =>
          (typeof entry[1] === "string" || typeof entry[1] === "number") &&
          !SIZE_STYLE_KEYS.has(kebabCaseStyleName(entry[0])),
      )
      // A Solid style value is written as given, as React keeps a unitless property unitless
      // (recharts spreads `style` into the div's style). Only the dimension props get `px`.
      .map(([key, value]) => `${kebabCaseStyleName(key)}: ${value}`)
      .join("; ")
  );
}

function styleEntry(key: string, value: string | number | undefined): string | undefined {
  const formatted = cssValue(value);
  return formatted == null ? undefined : `${key}: ${formatted}`;
}

function joinStyle(parts: ReadonlyArray<string | undefined>): string {
  return parts.filter((part): part is string => part != null && part.length > 0).join("; ");
}

function SizeDetectorContainer(props: Props): JSX.Element {
  // Arbitrary HTML attributes (role, aria-*, data-*, event handlers, …) are
  // forwarded onto the wrapper div, mirroring recharts' `{...others}` spread.
  // We omit every prop this component consumes itself so they don't leak onto
  // the DOM. (`omit` keeps the rest reactive — no destructuring.)
  const others = omit(
    props,
    "aspect",
    "width",
    "height",
    "minWidth",
    "minHeight",
    "initialDimension",
    "maxHeight",
    "children",
    "debounce",
    "id",
    "class",
    "style",
    "onResize",
    "ref",
    "data-testid",
  );
  const initialDimension = (): { width: number; height: number } =>
    props.initialDimension ?? defaultResponsiveContainerProps.initialDimension;
  const width = (): Percent | number | undefined => props.width;
  const height = (): Percent | number | undefined => props.height;
  const minWidth = (): string | number =>
    props.minWidth ?? defaultResponsiveContainerProps.minWidth;
  const debounce = (): number => props.debounce ?? defaultResponsiveContainerProps.debounce;
  const [containerSize, setMeasuredElement] = useElementSize({
    box: "content-box",
    get initialSize() {
      return initialDimension();
    },
    observe: true,
    // Without ResizeObserver (for example in jsdom) keep initialDimension instead of measuring zero
    measureWithoutResizeObserver: false,
    get throttleMs() {
      return debounce();
    },
    onResize: (size) => props.onResize?.(size.width, size.height),
  });
  const containerWidth = (): number => containerSize().width;
  const containerHeight = (): number => containerSize().height;

  const setRef = (el: HTMLDivElement): void => {
    const forwarded = props.ref;
    if (typeof forwarded === "function") {
      forwarded(el);
    }
    setMeasuredElement(el);
  };

  const calculated = createMemo(() =>
    calculateChartDimensions(containerWidth(), containerHeight(), {
      width: width(),
      height: height(),
      aspect: props.aspect,
      maxHeight: props.maxHeight,
    }),
  );

  const wrapperStyle = (): string =>
    joinStyle([
      styleObjectToString(props.style),
      styleEntry("width", width()),
      styleEntry("height", height()),
      styleEntry("min-width", minWidth()),
      styleEntry("min-height", props.minHeight),
      styleEntry("max-height", props.maxHeight),
    ]);

  createEffect(
    () => props.aspect,
    (aspect) => {
      warn(!aspect || aspect > 0, "The aspect(%s) must be greater than zero.", aspect);
    },
  );

  createEffect(
    () => ({
      containerWidth: containerWidth(),
      containerHeight: containerHeight(),
      calculatedWidth: calculated().calculatedWidth,
      calculatedHeight: calculated().calculatedHeight,
      width: width(),
      height: height(),
      minWidth: minWidth(),
      minHeight: props.minHeight,
      aspect: props.aspect,
    }),
    (value) => {
      warn(
        value.containerWidth < 0 ||
          value.containerHeight < 0 ||
          (value.calculatedWidth != null && value.calculatedWidth > 0) ||
          (value.calculatedHeight != null && value.calculatedHeight > 0),
        `The width(%s) and height(%s) of chart should be greater than 0,
       please check the style of container, or the props width(%s) and height(%s),
       or add a minWidth(%s) or minHeight(%s) or use aspect(%s) to control the
       height and width.`,
        value.calculatedWidth,
        value.calculatedHeight,
        value.width,
        value.height,
        value.minWidth,
        value.minHeight,
        value.aspect,
      );
    },
  );

  return (
    <div
      id={props.id ? `${props.id}` : undefined}
      class={["recharts-responsive-container", props.class]}
      style={wrapperStyle()}
      ref={setRef}
      data-testid={props["data-testid"]}
      {...others}
    >
      <div style={getInnerDivStyle({ width: width(), height: height() })}>
        <ResponsiveContainerContextProvider
          width={calculated().calculatedWidth}
          height={calculated().calculatedHeight}
        >
          {props.children}
        </ResponsiveContainerContextProvider>
      </div>
    </div>
  );
}

export function ResponsiveContainer(props: Props): JSX.Element {
  const responsiveContainerContext = useResponsiveContainerContext();
  const hasParentResponsiveContainer = createMemo(
    () =>
      responsiveContainerContext != null &&
      isPositiveNumber(responsiveContainerContext.width) &&
      isPositiveNumber(responsiveContainerContext.height),
  );

  const defaults = createMemo(() =>
    getDefaultWidthAndHeight({
      width: props.width,
      height: props.height,
      aspect: props.aspect,
    }),
  );

  const calculated = createMemo(() =>
    calculateChartDimensions(undefined, undefined, {
      width: defaults().width,
      height: defaults().height,
      aspect: props.aspect,
      maxHeight: props.maxHeight,
    }),
  );

  return (
    <>
      {hasParentResponsiveContainer() ? (
        props.children
      ) : isNumber(calculated().calculatedWidth) && isNumber(calculated().calculatedHeight) ? (
        <ResponsiveContainerContextProvider
          width={calculated().calculatedWidth}
          height={calculated().calculatedHeight}
        >
          {props.children}
        </ResponsiveContainerContextProvider>
      ) : (
        <SizeDetectorContainer {...props} width={defaults().width} height={defaults().height} />
      )}
    </>
  );
}
