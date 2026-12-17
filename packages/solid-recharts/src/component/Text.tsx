// Ported from recharts 3.11.3 src/component/Text.tsx.
//
// The word-measurement/wrapping helpers are pure (getStringSize/reduceCSSCalc/
// Global) and ported verbatim. Solid deviations on the component: forwardRef → `ref`
// prop; useMemo → createMemo; `className`→`class`, clsx → array `class`; React
// CSSProperties → Solid's kebab-case JSX.CSSProperties; the SVG passthrough props go
// through svgPropertiesAndEvents like the shape ports; the layout effect that measures the
// text after every render → an effect that tracks everything the size depends on.
import { type CamelSvgProps } from "../util/svgPropertiesNoEvents";
import { createEffect, createMemo, createSignal, For, omit, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { isNullish, isNumber, isNumOrStr } from "../util/DataUtils";
import { shallowEqual } from "../util/ShallowEqual";
import { Global } from "../util/Global";
import { getStringSize } from "../util/DOMUtils";
import { reduceCSSCalc } from "../util/ReduceCSSCalc";
import {
  svgPropertiesAndEvents,
  svgPropertiesAndEventsOfProps,
} from "../util/svgPropertiesAndEvents";
import { isWellBehavedNumber } from "../util/isWellBehavedNumber";
import { useId } from "../util/useId";
import { useBackwardsCompatibleTheme } from "../theme/useBackwardsCompatibleTheme";
import type { RechartsTheme, TextStyles } from "../theme/RechartsTheme";
import { cssStylesToSvgStyles } from "../theme/cssStylesToSvgStyles";
import { getEffectivePageBackground } from "../theme/pageBackground";
import { getLabelBackgroundZIndex, useLabelZIndex } from "../zIndex/labelBackgroundZIndex";
import { ZIndexLayer } from "../zIndex/ZIndexLayer";

const BREAKING_SPACES = /[ \f\n\r\t\v\u2028\u2029]+/;

interface Words {
  words: Array<string>;
  width: number | undefined;
}

interface WordsWithWidth {
  words: Array<string>;
  width: number;
}

interface WordWithComputedWidth {
  word: string;
  width: number;
}

interface CalculatedWordWidths {
  wordsWithComputedWidth: Array<WordWithComputedWidth>;
  spaceWidth: number;
}

type CalculateWordWidthsParam = Pick<TextProps, "children" | "breakAll" | "style">;

/*
 * A single lazily-created segmenter instance: constructing Intl.Segmenter is
 * measurably more expensive than segmenting with an existing one.
 * Availability itself is re-checked on every call so environments without
 * Intl.Segmenter (e.g. Firefox before 125) always take the fallback.
 */
let cachedGraphemeSegmenter: Intl.Segmenter | undefined;

const getGraphemeSegmenter = (): Intl.Segmenter | null => {
  const SegmenterImpl = typeof Intl === "undefined" ? undefined : Intl.Segmenter;
  if (typeof SegmenterImpl !== "function") {
    return null;
  }
  if (cachedGraphemeSegmenter === undefined) {
    cachedGraphemeSegmenter = new SegmenterImpl(undefined, { granularity: "grapheme" });
  }
  return cachedGraphemeSegmenter;
};

/**
 * Splits text into grapheme clusters (user-perceived characters) so that `breakAll`
 * wrapping and `maxLines` truncation never tear a cluster apart: ZWJ sequences,
 * combining marks, regional indicators and emoji modifiers stay together.
 * Falls back to code-point splitting (`Array.from`) when Intl.Segmenter is not
 * available (e.g. Firefox before 125), which preserves the previous behavior.
 */
const splitIntoGraphemes = (text: string): string[] => {
  const segmenter = getGraphemeSegmenter();
  if (segmenter == null) {
    return Array.from(text);
  }
  return Array.from(segmenter.segment(text), (graphemeSegment) => graphemeSegment.segment);
};

/** The words that a text wraps on: every grapheme with `breakAll`, else the space-separated words. */
const splitWords = (children: RenderableText, breakAll: boolean | undefined): string[] => {
  if (isNullish(children)) {
    return [];
  }
  return breakAll
    ? splitIntoGraphemes(children.toString())
    : children.toString().split(BREAKING_SPACES);
};

const calculateWordWidths = ({
  children,
  breakAll,
  style,
}: CalculateWordWidthsParam): CalculatedWordWidths | null => {
  try {
    const words = splitWords(children, breakAll);

    const wordsWithComputedWidth = words.map((word) => ({
      word,
      width: getStringSize(word, style).width,
    }));

    const spaceWidth = breakAll ? 0 : getStringSize("\u00A0", style).width;

    return { wordsWithComputedWidth, spaceWidth };
  } catch {
    return null;
  }
};

/**
 * @inline
 */
export type TextAnchor = "start" | "middle" | "end" | "inherit";

export function isValidTextAnchor(value: string | undefined): value is TextAnchor {
  return value === "start" || value === "middle" || value === "end" || value === "inherit";
}

/**
 * @inline
 */
export type TextVerticalAnchor = "start" | "middle" | "end";

/**
 * @inline
 */
export type RenderableText = string | number | boolean | null | undefined;

export function isRenderableText(val: unknown): val is RenderableText {
  return (
    isNullish(val) || typeof val === "string" || typeof val === "number" || typeof val === "boolean"
  );
}

/**
 * Props of the shape that is drawn behind the text.
 * Accepts the usual SVG `<rect>` attributes, such as `fill`, `fillOpacity`, `stroke`, `rx` and `class`.
 * Straight text uses a rectangle; text on a path uses a stroked copy of that path.
 * The position and size are measured from the rendered text.
 *
 * @since 3.11
 */
export type TextBackgroundProps = Omit<
  CamelSvgProps<JSX.RectSVGAttributes<SVGRectElement>>,
  "x" | "y" | "width" | "height" | "ref" | "children" | "transform" | "class" | "fill"
> & {
  class?: JSX.ClassValue;
  fill?: string;
  /**
   * Space between the text and the edge of the background, in pixels.
   * A number applies the same padding on all sides, an object sets horizontal and vertical padding separately.
   *
   * @defaultValue { x: 4, y: 2 }
   */
  padding?: number | { x?: number; y?: number };
  /**
   * zIndex layer of the background in a `Label` or `LabelList` inside a chart.
   * `Text` used on its own ignores it and draws the background right before the text,
   * because `Text` has no zIndex either. Without knowing which layer the text renders in,
   * a background in any other layer could end up above its own text, so right before the text is the only safe place.
   * In a label with a nonzero zIndex, 0 becomes -1, because layer 0 renders inside the label's own layer.
   *
   * @defaultValue 100 below the label zIndex, which is `DefaultZIndexes.labelBackground` for default labels
   */
  zIndex?: number;
};

/**
 * Props of the halo (text outline) drawn around the letters, as a lighter alternative to `background`.
 * Accepts a subset of the SVG `<text>` stroke attributes.
 *
 * @since 3.11
 */
export type TextHaloProps = {
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeLinejoin?: "miter" | "round" | "bevel" | "inherit";
};

interface TextProps {
  /**
   * When true, scales the text to fit within the specified width.
   * The text will be scaled down proportionally to fit the available space.
   *
   * **Important interactions:**
   * - Requires `width` to be defined to have any effect. If width is undefined, scaleToFit does nothing.
   * - When enabled, `maxLines` restrictions are bypassed and ellipsis truncation is disabled.
   * - Uses the first line's width to calculate the scale factor.
   * - The scaling transform is applied as `scale(width / lineWidth)`.
   *
   * @defaultValue false
   */
  scaleToFit?: boolean;

  /**
   * Text rotation angle in degrees.
   * Positive values rotate clockwise, negative values rotate counterclockwise.
   *
   * @defaultValue 0
   */
  angle?: number;

  /**
   * Horizontal text alignment within the text element.
   * - 'start': Text starts at the x coordinate (left-aligned for LTR text)
   * - 'middle': Text is centered on the x coordinate
   * - 'end': Text ends at the x coordinate (right-aligned for LTR text)
   * - 'inherit': Inherits the text-anchor from parent element
   *
   * **Note:** This controls horizontal alignment only and does not affect RTL text behavior.
   * This prop is also used when `textPath` is set.
   * @defaultValue 'start'
   */
  textAnchor?: TextAnchor;

  /**
   * Vertical text alignment relative to the y coordinate.
   * - 'start': Text baseline starts at y coordinate (text appears below the y position)
   * - 'middle': Text is vertically centered on the y coordinate
   * - 'end': Text baseline ends at y coordinate (text appears above the y position)
   *
   * **Note:** This controls vertical positioning only and does not affect RTL (right-to-left) text behavior.
   * The alignment calculation uses capHeight and lineHeight to determine the starting dy offset.
   * Ignored when `textPath` is set because the path controls the text's positioning.
   *
   * @defaultValue 'end'
   */
  verticalAnchor?: TextVerticalAnchor;

  /**
   * CSS styles to apply to the text element.
   * These styles are used for text measurement calculations when width constraints or scaleToFit are used.
   * Font-related properties (fontSize, fontFamily, fontWeight, etc.) are particularly important for accurate measurements.
   * When `textPath` is set, styles still apply to the rendered text, but only `scaleToFit` uses them for measurement.
   */
  style?: JSX.CSSProperties;

  /**
   * Line height for multi-line text.
   * Can be a number (height in pixels) or a string with CSS units.
   * Used to calculate spacing between lines when text wraps to multiple lines.
   * Also used in verticalAnchor calculations for positioning the text block.
   * Ignored when `textPath` is set because the text is rendered along a single path.
   * @defaultValue '1em'
   */
  lineHeight?: number | string;

  /**
   * When true, enables character-level breaking instead of word-level breaking.
   * - false: Text breaks at word boundaries (spaces, tabs, etc.)
   * - true: Text can break between any characters, useful for languages without spaces
   *
   * **Note:** Only effective when `width` is defined to enable line breaking.
   * Ignored when `textPath` is set because path text is not split into lines.
   * @defaultValue false
   */
  breakAll?: boolean;

  /**
   * The text content to render.
   * Can be a string or number. Numbers will be converted to strings.
   * undefined or null values will result in no text being rendered.
   * When `textPath` is set, the content is rendered directly inside the SVG `textPath` element.
   */
  children?: RenderableText;

  /**
   * Maximum number of lines to display when text wrapping is enabled.
   * When text exceeds this limit, it will be truncated with an ellipsis (…).
   *
   * **Important requirements for ellipsis truncation:**
   * - `width` must be defined (no effect when width is undefined)
   * - `scaleToFit` must be false (when scaleToFit is true, maxLines is bypassed)
   * - Text must actually overflow the specified maxLines or width constraints
   *
   * **Truncation behavior:**
   * - Uses binary search to find the optimal truncation point
   * - Adds ellipsis (…) at the end of the truncated text
   * - Ensures the truncated text + ellipsis fits within the constraints
   *
   * **Interaction with other props:**
   * - When `scaleToFit` is true, this property is ignored
   * - Requires `width` to be set for line breaking to occur
   * - Ignored when `textPath` is set because path text is rendered directly without truncation
   */
  maxLines?: number;
  /**
   * When width is specified, the text will automatically wrap by calculating the width of text.
   * When `textPath` is set, this prop does not wrap or constrain the path text; it only affects scaling when `scaleToFit` is enabled.
   */
  width?: number | string;
  /**
   * Where the text starts along the `textPath`: a length, or a percentage of the path.
   */
  startOffset?: number | string;
  /** Height of capital letters, used by `verticalAnchor`. */
  capHeight?: number | string;
  height?: number | string;
  offset?: number | string;
  /** A string, or Solid's structured class value (array / object). */
  class?: JSX.ClassValue;
  fill?: string;
  /**
   * When set, renders the text along the SVG path described by this `d` attribute.
   * In path mode, `breakAll`, `lineHeight`, `maxLines`, and `verticalAnchor` are ignored.
   *
   * @since 3.11
   */
  textPath?: string;
  /**
   * Draws a background behind the text, for example to keep a label readable on top of a filled shape.
   *
   * - `true` draws the background with default styles.
   *   The fill is the `pageBackground` color from the theme, or white when no theme is set.
   * - An object accepts SVG `<rect>` attributes such as `fill`, `stroke` and `rx`, a `padding` and a `zIndex`.
   * - `false` or `undefined` draws no background.
   *
   * The background is sized after the text renders, so it follows the content, font, line breaks and rotation.
   * For `textPath`, the background follows the same path as the text.
   * It is not rendered during server-side rendering.
   *
   * Inside a `Label` or `LabelList` in a chart, the rectangle renders in a zIndex layer below the label,
   * so overlapping labels never cover each other's text.
   *
   * @since 3.11
   * @example <Text background>Label</Text>
   * @example <Text background={{ fill: '#fff', stroke: '#000', rx: 2, padding: { x: 6, y: 3 } }}>Label</Text>
   */
  background?: boolean | TextBackgroundProps;

  /**
   * Draws an outline around the letters of the text, as a lighter alternative to `background`.
   *
   * - `true` draws the halo with default styles.
   *   The stroke is the `pageBackground` color from the theme, or white when no theme is set.
   * - An object accepts `stroke`, `strokeWidth`, `strokeOpacity` and `strokeLinejoin` to set them explicitly.
   * - `false` or `undefined` draws no halo.
   *
   * Unlike `background`, a halo needs no measurement, so it is drawn during server-side rendering.
   *
   * @since 3.11
   * @example <Text halo>Label</Text>
   * @example <Text halo={{ stroke: '#fff', strokeWidth: 4 }}>Label</Text>
   */
  halo?: boolean | TextHaloProps;
}

export type Props = Omit<
  CamelSvgProps<JSX.TextSVGAttributes<SVGTextElement>>,
  "textAnchor" | "verticalAnchor" | "style" | "children" | "class" | "fill"
> &
  TextProps;

type CalculateWordsByLinesProps = Pick<TextProps, "maxLines" | "children" | "style" | "breakAll">;

const calculate = (
  words: ReadonlyArray<WordWithComputedWidth>,
  lineWidth: number | string | undefined,
  spaceWidth: number,
  scaleToFit: boolean,
): ReadonlyArray<WordsWithWidth> =>
  words.reduce((result: Array<WordsWithWidth>, { word, width }) => {
    const currentLine = result[result.length - 1];

    if (
      currentLine &&
      width != null &&
      (lineWidth == null ||
        scaleToFit ||
        currentLine.width + width + spaceWidth < Number(lineWidth))
    ) {
      // Word can be added to an existing line
      currentLine.words.push(word);
      currentLine.width += width + spaceWidth;
    } else {
      // Add first word to line or word is too long to scaleToFit on existing line
      const newLine: WordsWithWidth = { words: [word], width };
      result.push(newLine);
    }

    return result;
  }, []);

const findLongestLine = (words: ReadonlyArray<WordsWithWidth>): WordsWithWidth =>
  words.reduce((a: WordsWithWidth, b: WordsWithWidth) => (a.width > b.width ? a : b));

const suffix = "…";

const checkOverflow = (
  text: ReadonlyArray<string>,
  index: number,
  breakAll: TextProps["breakAll"],
  style: TextProps["style"],
  maxLines: number,
  lineWidth: number | string | undefined,
  spaceWidth: number,
  scaleToFit: boolean,
): [boolean, ReadonlyArray<Words>] => {
  const tempText = text.slice(0, index).join("");

  const words = calculateWordWidths({
    breakAll,
    style,
    children: tempText + suffix,
  });

  if (!words) {
    return [false, []];
  }

  const result: ReadonlyArray<WordsWithWidth> = calculate(
    words.wordsWithComputedWidth,
    lineWidth,
    spaceWidth,
    scaleToFit,
  );

  const doesOverflow =
    result.length > maxLines || findLongestLine(result).width > Number(lineWidth);

  return [doesOverflow, result];
};

const calculateWordsByLines = (
  { maxLines, children, style, breakAll }: CalculateWordsByLinesProps,
  initialWordsWithComputedWith: ReadonlyArray<WordWithComputedWidth>,
  spaceWidth: number,
  lineWidth: number | string | undefined,
  scaleToFit: boolean,
): ReadonlyArray<Words> => {
  const shouldLimitLines = isNumber(maxLines);
  const originalResult: ReadonlyArray<WordsWithWidth> = calculate(
    initialWordsWithComputedWith,
    lineWidth,
    spaceWidth,
    scaleToFit,
  );

  if (!shouldLimitLines || scaleToFit || originalResult.length === 0) {
    return originalResult;
  }

  const overflows =
    originalResult.length > maxLines || findLongestLine(originalResult).width > Number(lineWidth);
  if (!overflows) {
    return originalResult;
  }

  const text = splitIntoGraphemes(String(children));
  let start = 0;
  let end = text.length - 1;

  // Keep the last fitting prefix, including the final candidate in the search range.
  let trimmedResult: ReadonlyArray<Words> | undefined;

  while (start <= end) {
    const middle = Math.floor((start + end) / 2);
    const [doesOverflow, result] = checkOverflow(
      text,
      middle,
      breakAll,
      style,
      maxLines,
      lineWidth,
      spaceWidth,
      scaleToFit,
    );

    if (doesOverflow) {
      end = middle - 1;
    } else {
      trimmedResult = result;
      start = middle + 1;
    }
  }

  // Fallback to originalResult (result without trimming) if we cannot find the
  // where to trim.  This should not happen :tm:
  return trimmedResult || originalResult;
};

const getWordsWithoutCalculate = (children: RenderableText): Array<Words> => {
  const words = !isNullish(children) ? children.toString().split(BREAKING_SPACES) : [];
  return [{ words, width: undefined }];
};

type GetWordsByLinesProps = Pick<
  TextProps,
  "width" | "scaleToFit" | "children" | "style" | "breakAll" | "maxLines"
>;

export const getWordsByLines = ({
  width,
  scaleToFit,
  children,
  style,
  breakAll,
  maxLines,
}: GetWordsByLinesProps): ReadonlyArray<Words> => {
  // Only perform calculations if using features that require them (multiline, scaleToFit)
  if ((width || scaleToFit) && !Global.isSsr) {
    const wordWidths = calculateWordWidths({ breakAll, children, style });
    if (wordWidths == null) {
      return getWordsWithoutCalculate(children);
    }
    return calculateWordsByLines(
      { breakAll, children, maxLines, style },
      wordWidths.wordsWithComputedWidth,
      wordWidths.spaceWidth,
      width,
      Boolean(scaleToFit),
    );
  }
  return getWordsWithoutCalculate(children);
};

/**
 * True if `getWordsByLines` returns no line, which makes the Text draw nothing: it measures and
 * finds no word to measure. Decided without measuring.
 */
const hasNoLines = ({
  width,
  scaleToFit,
  children,
  breakAll,
}: Pick<GetWordsByLinesProps, "width" | "scaleToFit" | "children" | "breakAll">): boolean =>
  Boolean(width || scaleToFit) && !Global.isSsr && splitWords(children, breakAll).length === 0;

const DEFAULT_FILL = "#808080";

const defaultLegacyThemeProps: TextStyles = {
  fill: DEFAULT_FILL,
};

type BackgroundFill = {
  fill?: string;
};

/**
 * Without a theme, charts are designed for a white background.
 */
const defaultLegacyBackgroundProps: BackgroundFill = {
  fill: "#fff",
};

const defaultBackgroundPadding = { x: 4, y: 2 } as const;

const defaultBackgroundRadius = 4;

function selectBackgroundFill(theme: RechartsTheme): BackgroundFill | undefined {
  const pageBackground = getEffectivePageBackground(theme);
  return typeof pageBackground === "string" ? { fill: pageBackground } : undefined;
}

type HaloStroke = {
  stroke?: string;
};

/**
 * Without a theme, charts are designed for a white background.
 */
const defaultLegacyHaloStroke: HaloStroke = { stroke: "#fff" };

const defaultHaloStrokeWidth = 3;

const defaultHaloStrokeLinejoin = "round" as const;

function selectHaloStroke(theme: RechartsTheme): HaloStroke | undefined {
  const pageBackground = getEffectivePageBackground(theme);
  return typeof pageBackground === "string" ? { stroke: pageBackground } : undefined;
}

/**
 * The geometry of the text bounding box, in the text's own coordinate system.
 */
export type TextBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type TextPathMetrics = {
  pathLength: number;
  textLength: number;
  textHeight: number;
  startOffset: number;
};

export type TextPathBackgroundGeometry = {
  start: number;
  length: number;
  strokeWidth: number;
};

export function resolveBackgroundPadding(padding: TextBackgroundProps["padding"]): {
  x: number;
  y: number;
} {
  if (isNumber(padding)) {
    return { x: padding, y: padding };
  }
  return {
    x: padding?.x ?? defaultBackgroundPadding.x,
    y: padding?.y ?? defaultBackgroundPadding.y,
  };
}

/**
 * Returns the rectangle of the text background, or null if there is no text to put a background behind.
 * @param textBox bounding box of the text element
 * @param padding padding around the text
 * @returns background rectangle
 */
export function getTextBackgroundRect(
  textBox: TextBox,
  padding: TextBackgroundProps["padding"],
): TextBox | null {
  if (textBox.width <= 0 || textBox.height <= 0) {
    return null;
  }
  const { x: paddingX, y: paddingY } = resolveBackgroundPadding(padding);
  return {
    x: textBox.x - paddingX,
    y: textBox.y - paddingY,
    width: textBox.width + 2 * paddingX,
    height: textBox.height + 2 * paddingY,
  };
}

export function getTextPathBackgroundGeometry(
  metrics: TextPathMetrics,
  padding: TextBackgroundProps["padding"],
  textAnchor: TextAnchor,
): TextPathBackgroundGeometry | null {
  const { pathLength, textLength, textHeight, startOffset } = metrics;
  if (pathLength <= 0 || textLength <= 0 || textHeight <= 0) {
    return null;
  }

  const { x: paddingX, y: paddingY } = resolveBackgroundPadding(padding);
  let anchorOffset = 0;
  if (textAnchor === "middle") {
    anchorOffset = textLength / 2;
  } else if (textAnchor === "end") {
    anchorOffset = textLength;
  }
  const unclampedStart = startOffset - anchorOffset - paddingX;
  const unclampedEnd = startOffset - anchorOffset + textLength + paddingX;
  const start = Math.max(0, Math.min(pathLength, unclampedStart));
  const end = Math.max(0, Math.min(pathLength, unclampedEnd));

  if (end <= start) {
    return null;
  }

  return {
    start,
    length: end - start,
    strokeWidth: textHeight + 2 * paddingY,
  };
}

function isSameTextBox(a: TextBox | null, b: TextBox): boolean {
  return a != null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function isSameTextPathMetrics(a: TextPathMetrics | null, b: TextPathMetrics): boolean {
  return (
    a != null &&
    a.pathLength === b.pathLength &&
    a.textLength === b.textLength &&
    a.textHeight === b.textHeight &&
    a.startOffset === b.startOffset
  );
}

function resolveTextPathStartOffset(
  textPathNode: SVGTextPathElement,
  startOffset: TextProps["startOffset"],
  pathLength: number,
): number {
  const resolvedOffset = textPathNode.startOffset?.baseVal?.value;
  if (isWellBehavedNumber(resolvedOffset)) {
    return resolvedOffset;
  }
  if (isNumber(startOffset)) {
    return startOffset;
  }
  if (typeof startOffset === "string") {
    const parsedOffset = Number.parseFloat(startOffset);
    if (Number.isFinite(parsedOffset)) {
      return startOffset.trim().endsWith("%") ? (parsedOffset / 100) * pathLength : parsedOffset;
    }
  }
  return 0;
}

function resolveTextPathHeight(textPathNode: SVGTextPathElement, textNode: SVGTextElement): number {
  const fontSize = Number.parseFloat(window.getComputedStyle(textPathNode).fontSize);
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize : textNode.getBBox().height;
}

function resolveBackgroundStrokeWidth(strokeWidth: TextBackgroundProps["strokeWidth"]): number {
  if (strokeWidth == null) {
    return 1;
  }
  const parsedStrokeWidth = isNumber(strokeWidth) ? strokeWidth : Number.parseFloat(strokeWidth);
  return Number.isFinite(parsedStrokeWidth) ? Math.max(0, parsedStrokeWidth) : 1;
}

function resolveBackgroundSettings(
  background: TextProps["background"],
): TextBackgroundProps | undefined {
  if (background === true) {
    return {};
  }
  if (background == null || background === false) {
    return undefined;
  }
  return background;
}

function resolveHaloSettings(halo: TextProps["halo"]): TextHaloProps | undefined {
  if (halo === true) {
    return {};
  }
  if (halo == null || halo === false) {
    return undefined;
  }
  return halo;
}

export const textDefaultProps = {
  angle: 0,
  breakAll: false,
  // Magic number from d3
  capHeight: "0.71em",
  lineHeight: "1em",
  scaleToFit: false,
  textAnchor: "start",
  // Maintain compat with existing charts / default SVG behavior
  verticalAnchor: "end",
  x: 0,
  y: 0,
} as const satisfies Partial<Props>;

/** Props that must not reach the DOM as they are: the component computes their attributes itself. */
const HANDLED_KEYS = [
  "x",
  "y",
  "dx",
  "dy",
  "angle",
  "lineHeight",
  "capHeight",
  "scaleToFit",
  "textAnchor",
  "verticalAnchor",
  "breakAll",
  "children",
  "class",
  "ref",
  "style",
  "textPath",
  "startOffset",
  "background",
  "halo",
] as const;

type Position = { x: number; y: number };

/**
 * The anchor point of a text, or null if the text draws nothing (recharts Text.tsx:894-900):
 * x and y must be numbers or strings, the text must have a line, and x + dx and y + dy must be finite.
 */
const getTextPosition = (
  text: Pick<Props, "x" | "y" | "dx" | "dy">,
  lineCount: number,
): Position | null => {
  const propsX = text.x === undefined ? textDefaultProps.x : text.x;
  const propsY = text.y === undefined ? textDefaultProps.y : text.y;
  if (!isNumOrStr(propsX) || !isNumOrStr(propsY) || lineCount === 0) {
    return null;
  }
  const { dx, dy } = text;
  const x = Number(propsX) + (isNumber(dx) ? dx : 0);
  const y = Number(propsY) + (isNumber(dy) ? dy : 0);
  return isWellBehavedNumber(x) && isWellBehavedNumber(y) ? { x, y } : null;
};

/**
 * True if a Text with these props draws something; the same test as `Text`, decided without measuring
 * the words. A list of texts filters on it, so that each item it renders draws an element.
 */
export const isTextDrawn = (text: Props): boolean =>
  getTextPosition(
    text,
    hasNoLines({
      width: text.width,
      scaleToFit: text.scaleToFit ?? textDefaultProps.scaleToFit,
      children: text.children,
      breakAll: text.breakAll ?? textDefaultProps.breakAll,
    })
      ? 0
      : 1,
  ) != null;

function isSamePosition(a: Position | null, b: Position | null): boolean {
  return a === b || (a != null && b != null && a.x === b.x && a.y === b.y);
}

const getStartDy = (
  verticalAnchor: TextVerticalAnchor,
  lineCount: number,
  lineHeight: number | string,
  capHeight: number | string,
): string => {
  switch (verticalAnchor) {
    case "start":
      return reduceCSSCalc(`calc(${capHeight})`);
    case "middle":
      return reduceCSSCalc(`calc(${(lineCount - 1) / 2} * -${lineHeight} + (${capHeight} / 2))`);
    default:
      return reduceCSSCalc(`calc(${lineCount - 1} * -${lineHeight})`);
  }
};

/** What a Text computes from its props, and the elements it draws with it. */
const createText = (props: Props) => {
  // A prop set to `undefined` takes its default too, which `merge` would not do.
  const angle = (): number => props.angle ?? textDefaultProps.angle;
  const breakAll = (): boolean => props.breakAll ?? textDefaultProps.breakAll;
  const scaleToFit = (): boolean => props.scaleToFit ?? textDefaultProps.scaleToFit;
  const lineHeight = (): number | string => props.lineHeight ?? textDefaultProps.lineHeight;
  const textAnchor = (): TextAnchor => props.textAnchor ?? textDefaultProps.textAnchor;

  const typography = useBackwardsCompatibleTheme<TextStyles>(
    (theme) => theme.typography,
    () => ({ fill: props.fill }),
    defaultLegacyThemeProps,
  );
  const textPathId = useId();

  const textStyle = createMemo<JSX.CSSProperties>(
    () => cssStylesToSvgStyles({ ...typography(), ...props.style }),
    { equals: shallowEqual },
  );

  const wordsByLines = createMemo<ReadonlyArray<Words>>(() =>
    getWordsByLines({
      breakAll: breakAll(),
      children: props.children,
      maxLines: props.maxLines,
      scaleToFit: scaleToFit(),
      style: textStyle(),
      width: props.width,
    }),
  );

  /** The anchor point of the text, or null if there is nothing to render. */
  const position = createMemo<Position | null>(
    () => getTextPosition(props, wordsByLines().length),
    { equals: isSamePosition },
  );

  const startDy = createMemo(() =>
    getStartDy(
      props.verticalAnchor ?? textDefaultProps.verticalAnchor,
      wordsByLines().length,
      lineHeight(),
      props.capHeight ?? textDefaultProps.capHeight,
    ),
  );

  const transform = createMemo<string | undefined>(() => {
    const transforms: string[] = [];
    const firstLine = wordsByLines()[0];
    if (scaleToFit() && firstLine != null) {
      const lineWidth = firstLine.width;
      const width = props.width;
      transforms.push(`scale(${isNumber(width) && isNumber(lineWidth) ? width / lineWidth : 1})`);
    }
    if (angle() && props.textPath == null) {
      /*
       * textPath-driven labels are rotated using CSS transforms
       * to keep previous behavior unchanged.
       */
      transforms.push(`rotate(${angle()}, ${position()?.x}, ${position()?.y})`);
    }
    return transforms.length > 0 ? transforms.join(" ") : undefined;
  });

  const finalStyle = (): JSX.CSSProperties => {
    /*
     * If the Text is driven by a textPath then we apply CSS rotations
     * where we can set transform-box: 'fill-box'
     */
    if (angle() && props.textPath != null) {
      return {
        transform: `rotate(${angle()}deg)`,
        "transform-origin": "center",
        "transform-box": "fill-box",
        ...textStyle(),
      };
    }
    return textStyle();
  };

  const haloSettings = createMemo(() => resolveHaloSettings(props.halo));
  const haloStroke = useBackwardsCompatibleTheme<HaloStroke>(
    selectHaloStroke,
    () => ({ stroke: haloSettings()?.stroke }),
    defaultLegacyHaloStroke,
  );
  const haloAttributes = (): Record<string, unknown> | undefined => {
    const settings = haloSettings();
    return settings == null
      ? undefined
      : {
          stroke: haloStroke().stroke,
          "stroke-width": settings.strokeWidth ?? defaultHaloStrokeWidth,
          "stroke-linejoin": settings.strokeLinejoin ?? defaultHaloStrokeLinejoin,
          "stroke-opacity": settings.strokeOpacity,
          "paint-order": "stroke fill",
        };
  };

  const restProps = omit(props, ...HANDLED_KEYS);
  const textAttributes = createMemo<Record<string, unknown>>(
    () => ({
      transform: transform(),
      ...svgPropertiesAndEventsOfProps(restProps),
      /*
       * The halo comes last so it takes over an explicit stroke prop.
       * Overlapping labels are not specially handled: where two labels overlap, a halo can cover its neighbor's text.
       */
      ...haloAttributes(),
    }),
    { equals: shallowEqual },
  );

  const backgroundSettings = createMemo(() => resolveBackgroundSettings(props.background));
  const hasBackground = createMemo(() => backgroundSettings() != null);
  const backgroundFill = useBackwardsCompatibleTheme<BackgroundFill>(
    selectBackgroundFill,
    () => ({ fill: backgroundSettings()?.fill }),
    defaultLegacyBackgroundProps,
  );
  const labelZIndex = useLabelZIndex();
  const backgroundLayer = createMemo<number | undefined>(() => {
    const enclosing = labelZIndex();
    return enclosing == null ? undefined : getLabelBackgroundZIndex(enclosing, props.background);
  });

  const [textNode, setTextNode] = createSignal<SVGTextElement | null>(null);
  const [textPathNode, setTextPathNode] = createSignal<SVGTextPathElement | null>(null);
  const [pathNode, setPathNode] = createSignal<SVGPathElement | null>(null);
  const [textBox, setTextBox] = createSignal<TextBox | null>(null, {
    equals: (a, b) => a === b || (b != null && isSameTextBox(a, b)),
  });
  const [textPathMetrics, setTextPathMetrics] = createSignal<TextPathMetrics | null>(null, {
    equals: (a, b) => a === b || (b != null && isSameTextPathMetrics(a, b)),
  });

  /*
   * The background is sized from the rendered text, so that it follows the actual font, line breaks and anchors.
   * The compute phase reads everything that can change the size or the position of the text.
   */
  createEffect(
    () => {
      if (!hasBackground() || position() == null) {
        return undefined;
      }
      return {
        node: textNode(),
        textPath: props.textPath,
        textPathNode: textPathNode(),
        pathNode: pathNode(),
        startOffset: props.startOffset,
        dependencies: [
          wordsByLines(),
          startDy(),
          lineHeight(),
          textAnchor(),
          finalStyle(),
          textAttributes(),
          props.class,
          props.children,
        ],
      };
    },
    (measured) => {
      const node = measured?.node;
      if (measured == null || node == null || typeof node.getBBox !== "function") {
        return;
      }
      try {
        if (measured.textPath != null) {
          const { pathNode: path, textPathNode: textOnPath, startOffset } = measured;
          if (
            textOnPath == null ||
            path == null ||
            typeof textOnPath.getComputedTextLength !== "function" ||
            typeof path.getTotalLength !== "function"
          ) {
            return;
          }
          const pathLength = path.getTotalLength();
          setTextPathMetrics({
            pathLength,
            textLength: textOnPath.getComputedTextLength(),
            textHeight: resolveTextPathHeight(textOnPath, node),
            startOffset: resolveTextPathStartOffset(textOnPath, startOffset, pathLength),
          });
          return;
        }
        const { x, y, width, height } = node.getBBox();
        setTextBox({ x, y, width, height });
      } catch {
        // SVG measurement can fail when the element is detached or unsupported by the renderer.
      }
    },
  );

  const TextElement = (): JSX.Element => (
    <text
      {...textAttributes()}
      style={finalStyle()}
      ref={[setTextNode, props.ref]}
      x={position()?.x}
      y={position()?.y}
      class={["recharts-text", props.class]}
      text-anchor={textAnchor()}
    >
      <Show
        when={props.textPath != null}
        fallback={
          <For each={wordsByLines()} keyed={false}>
            {(line, index) => (
              <tspan x={position()?.x} dy={index === 0 ? startDy() : lineHeight()}>
                {line().words.join(breakAll() ? "" : " ")}
              </tspan>
            )}
          </For>
        }
      >
        <defs>
          <path ref={setPathNode} id={textPathId} d={props.textPath} />
        </defs>
        <textPath
          ref={setTextPathNode}
          {...{ "xlink:href": `#${textPathId}`, startOffset: props.startOffset }}
        >
          {props.children}
        </textPath>
      </Show>
    </text>
  );

  /** The attributes that the straight and the curved background share. */
  const backgroundAttributes = createMemo<Record<string, unknown>>(
    () => {
      const settings = backgroundSettings() ?? {};
      const rectProps = omit(settings, "padding", "class");
      return {
        ...svgPropertiesAndEvents({ ...rectProps }),
        "pointer-events":
          settings.pointerEvents ?? finalStyle()["pointer-events"] ?? props.pointerEvents,
      };
    },
    { lazy: true },
  );

  const BackgroundRect = (): JSX.Element => {
    const rect = createMemo(() => {
      const box = textBox();
      return box == null ? null : getTextBackgroundRect(box, backgroundSettings()?.padding);
    });
    return (
      <Show when={rect()}>
        {(box) => (
          <rect
            rx={defaultBackgroundRadius}
            {...backgroundAttributes()}
            fill={backgroundFill().fill}
            class={["recharts-text-background", backgroundSettings()?.class]}
            transform={transform()}
            x={box().x}
            y={box().y}
            width={box().width}
            height={box().height}
          />
        )}
      </Show>
    );
  };

  const BackgroundPath = (): JSX.Element => {
    const geometry = createMemo(() => {
      const metrics = textPathMetrics();
      return metrics == null
        ? null
        : getTextPathBackgroundGeometry(metrics, backgroundSettings()?.padding, textAnchor());
    });
    const outlineWidth = createMemo(() =>
      resolveBackgroundStrokeWidth(backgroundSettings()?.strokeWidth),
    );
    const hasOutline = createMemo(() => {
      const stroke = backgroundSettings()?.stroke;
      return stroke != null && stroke !== "none" && outlineWidth() > 0;
    });
    const pathAttributes = createMemo(() =>
      omit(backgroundAttributes(), "fill-opacity", "stroke", "stroke-opacity", "stroke-width"),
    );
    return (
      <Show when={geometry()}>
        {(path) => (
          <>
            <Show when={hasOutline()}>
              <path
                {...pathAttributes()}
                d={props.textPath}
                fill="none"
                stroke={backgroundSettings()?.stroke}
                stroke-opacity={backgroundSettings()?.strokeOpacity}
                stroke-width={path().strokeWidth + 2 * outlineWidth()}
                stroke-linecap="round"
                stroke-dasharray={`${path().length}px ${textPathMetrics()?.pathLength}px`}
                stroke-dashoffset={`${-path().start}px`}
                class={[
                  "recharts-text-background",
                  "recharts-text-path-background-outline",
                  backgroundSettings()?.class,
                ]}
              />
            </Show>
            <path
              {...pathAttributes()}
              d={props.textPath}
              fill="none"
              stroke={backgroundFill().fill}
              stroke-opacity={backgroundSettings()?.fillOpacity}
              stroke-width={path().strokeWidth}
              stroke-linecap="round"
              stroke-dasharray={`${path().length}px ${textPathMetrics()?.pathLength}px`}
              stroke-dashoffset={`${-path().start}px`}
              class={[
                "recharts-text-background",
                "recharts-text-path-background",
                backgroundSettings()?.class,
              ]}
            />
          </>
        )}
      </Show>
    );
  };

  const Background = (): JSX.Element => (
    <Show when={props.textPath != null} fallback={<BackgroundRect />}>
      <BackgroundPath />
    </Show>
  );

  const TextWithBackground = (): JSX.Element => (
    <g class="recharts-text-with-background">
      <Show when={backgroundLayer() != null} fallback={<Background />}>
        <ZIndexLayer zIndex={backgroundLayer()}>
          <Background />
        </ZIndexLayer>
      </Show>
      <TextElement />
    </g>
  );

  return { position, hasBackground, TextElement, TextWithBackground };
};

export const Text = (props: Props): JSX.Element => {
  const text = createText(props);
  return (
    <Show when={text.position() != null}>
      <Show when={text.hasBackground()} fallback={<text.TextElement />}>
        <text.TextWithBackground />
      </Show>
    </Show>
  );
};

/**
 * A Text that the caller has checked with `isTextDrawn`. It draws the same elements as `Text`, and its
 * root element is fixed when it mounts: the `<text>`, or the `<g>` that holds the text and its
 * background if `background` is set then. The caller mounts a new one when `background` is switched on
 * or off, as React mounts a new root element in recharts. A list of them is a list of elements,
 * which the parent inserts without tracking each item.
 */
export const DrawnText = (props: Props): JSX.Element => {
  const text = createText(props);
  const Root = untrack(text.hasBackground) ? text.TextWithBackground : text.TextElement;
  return <Root />;
};
