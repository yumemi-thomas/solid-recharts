// Ported from recharts 3.8.1 (allowlist is framework-agnostic data).
// recharts uses Record<PropertyKey, any> + an `as` cast; here: unknown + allowlist Set + Partial<T> return (no assertions).
// Renamed props are also accepted. Keep their names in the rename map only.
const unchangedSvgKeys = [
  "aria-activedescendant",
  "aria-atomic",
  "aria-autocomplete",
  "aria-busy",
  "aria-checked",
  "aria-colcount",
  "aria-colindex",
  "aria-colspan",
  "aria-controls",
  "aria-current",
  "aria-describedby",
  "aria-details",
  "aria-disabled",
  "aria-errormessage",
  "aria-expanded",
  "aria-flowto",
  "aria-haspopup",
  "aria-hidden",
  "aria-invalid",
  "aria-keyshortcuts",
  "aria-label",
  "aria-labelledby",
  "aria-level",
  "aria-live",
  "aria-modal",
  "aria-multiline",
  "aria-multiselectable",
  "aria-orientation",
  "aria-owns",
  "aria-placeholder",
  "aria-posinset",
  "aria-pressed",
  "aria-readonly",
  "aria-relevant",
  "aria-required",
  "aria-roledescription",
  "aria-rowcount",
  "aria-rowindex",
  "aria-rowspan",
  "aria-selected",
  "aria-setsize",
  "aria-sort",
  "aria-valuemax",
  "aria-valuemin",
  "aria-valuenow",
  "aria-valuetext",
  "color",
  "height",
  "id",
  "lang",
  "max",
  "media",
  "method",
  "min",
  "name",
  "style",
  // 'type' is intentionally omitted: it conflicts with the recharts `type` prop and no
  // SVG element we use needs it (recharts PR #3327).
  "target",
  "width",
  "role",
  "accumulate",
  "additive",
  "allowReorder",
  "alphabetic",
  "amplitude",
  "ascent",
  "attributeName",
  "attributeType",
  "autoReverse",
  "azimuth",
  "baseFrequency",
  "baseProfile",
  "bbox",
  "begin",
  "bias",
  "by",
  "calcMode",
  "clip",
  "clipPathUnits",
  "contentScriptType",
  "contentStyleType",
  "cursor",
  "cx",
  "cy",
  "d",
  "decelerate",
  "descent",
  "diffuseConstant",
  "direction",
  "display",
  "divisor",
  "dur",
  "dx",
  "dy",
  "edgeMode",
  "elevation",
  "end",
  "exponent",
  "externalResourcesRequired",
  "fill",
  "filter",
  "filterRes",
  "filterUnits",
  "focusable",
  "format",
  "from",
  "fx",
  "fy",
  "g1",
  "g2",
  "glyphRef",
  "gradientTransform",
  "gradientUnits",
  "hanging",
  "href",
  "ideographic",
  "in2",
  "in",
  "intercept",
  "k1",
  "k2",
  "k3",
  "k4",
  "k",
  "kernelMatrix",
  "kernelUnitLength",
  "kerning",
  "keyPoints",
  "keySplines",
  "keyTimes",
  "lengthAdjust",
  "limitingConeAngle",
  "local",
  "markerHeight",
  "markerUnits",
  "markerWidth",
  "mask",
  "maskContentUnits",
  "maskUnits",
  "mathematical",
  "mode",
  "numOctaves",
  "offset",
  "opacity",
  "operator",
  "order",
  "orient",
  "orientation",
  "origin",
  "overflow",
  "pathLength",
  "patternContentUnits",
  "patternTransform",
  "patternUnits",
  "pointsAtX",
  "pointsAtY",
  "pointsAtZ",
  "preserveAlpha",
  "preserveAspectRatio",
  "primitiveUnits",
  "r",
  "radius",
  "refX",
  "refY",
  "repeatCount",
  "repeatDur",
  "requiredExtensions",
  "requiredFeatures",
  "restart",
  "result",
  "rotate",
  "rx",
  "ry",
  "seed",
  "slope",
  "spacing",
  "specularConstant",
  "specularExponent",
  "speed",
  "spreadMethod",
  "startOffset",
  "stdDeviation",
  "stemh",
  "stemv",
  "stitchTiles",
  "string",
  "stroke",
  "surfaceScale",
  "systemLanguage",
  "tableValues",
  "targetX",
  "targetY",
  "textLength",
  "to",
  "transform",
  "u1",
  "u2",
  "unicode",
  "values",
  "version",
  "viewTarget",
  "visibility",
  "widths",
  "x1",
  "x2",
  "x",
  "xChannelSelector",
  "xmlns",
  "xmlnsXlink",
  "xmlSpace",
  "y1",
  "y2",
  "y",
  "yChannelSelector",
  "z",
  "zoomAndPan",
  "ref",
  "key",
  "angle",
] as const;

export type SVGElementPropKeysType = (typeof unchangedSvgKeys)[number] | SvgCamelRenameKey;
export type DataAttributeKeyType = `data-${string}`;

export function isDataAttribute(key: string): key is DataAttributeKeyType {
  return key.startsWith("data-");
}

// recharts (like React) names SVG props in camelCase; the REAL SVG attribute name
// for the hyphenated presentation/font/xlink attributes differs. Solid spreads keys
// verbatim — it does NOT camelCase→kebab convert — so `strokeWidth` would emit an
// invalid `strokeWidth` attribute the browser ignores instead of `stroke-width`.
// This map renames just those keys on the way out. Genuinely-camelCase SVG
// attributes (viewBox, gradientTransform, attributeName, clipPathUnits, …) are
// intentionally ABSENT here and pass through unchanged.
//
// Most of these props have their kebab-case spelling as attribute (`strokeWidth` → `stroke-width`): the map is
// built from their names, which is smaller than writing every attribute out.
const KEBAB_CASE_SVG_PROPS = [
  "accentHeight",
  "alignmentBaseline",
  "arabicForm",
  "baselineShift",
  "capHeight",
  "clipPath",
  "clipRule",
  "colorInterpolation",
  "colorInterpolationFilters",
  "colorProfile",
  "colorRendering",
  "dominantBaseline",
  "enableBackground",
  "fillOpacity",
  "fillRule",
  "floodColor",
  "floodOpacity",
  "fontFamily",
  "fontSize",
  "fontSizeAdjust",
  "fontStretch",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "glyphName",
  "glyphOrientationHorizontal",
  "glyphOrientationVertical",
  "horizAdvX",
  "horizOriginX",
  "imageRendering",
  "letterSpacing",
  "lightingColor",
  "markerEnd",
  "markerMid",
  "markerStart",
  "overlinePosition",
  "overlineThickness",
  "paintOrder",
  "pointerEvents",
  "renderingIntent",
  "shapeRendering",
  "stopColor",
  "stopOpacity",
  "strikethroughPosition",
  "strikethroughThickness",
  "strokeDasharray",
  "strokeDashoffset",
  "strokeLinecap",
  "strokeLinejoin",
  "strokeMiterlimit",
  "strokeOpacity",
  "strokeWidth",
  "textAnchor",
  "textDecoration",
  "textRendering",
  "underlinePosition",
  "underlineThickness",
  "unicodeBidi",
  "unicodeRange",
  "unitsPerEm",
  "vAlphabetic",
  "vHanging",
  "vIdeographic",
  "vMathematical",
  "vectorEffect",
  "vertAdvY",
  "vertOriginX",
  "vertOriginY",
  "wordSpacing",
  "writingMode",
  "xHeight",
] as const;

/** The other renames. */
const OTHER_SVG_RENAMES = {
  className: "class",
  tabIndex: "tabindex",
  panose1: "panose-1",
  xlinkActuate: "xlink:actuate",
  xlinkArcrole: "xlink:arcrole",
  xlinkHref: "xlink:href",
  xlinkRole: "xlink:role",
  xlinkShow: "xlink:show",
  xlinkTitle: "xlink:title",
  xlinkType: "xlink:type",
  xmlBase: "xml:base",
  xmlLang: "xml:lang",
} as const satisfies Readonly<Record<string, string>>;

/** `strokeWidth` → `stroke-width`. */
type KebabCase<S extends string> = S extends `${infer Head}${infer Tail}`
  ? `${Head extends Lowercase<Head> ? Head : `-${Lowercase<Head>}`}${KebabCase<Tail>}`
  : S;

const kebabCase = (key: string): string =>
  key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const SVG_ATTRIBUTE_RENAMES: ReadonlyMap<string, string> = new Map<string, string>([
  ...KEBAB_CASE_SVG_PROPS.map((key): [string, string] => [key, kebabCase(key)]),
  ...Object.entries(OTHER_SVG_RENAMES),
]);

type KebabCaseSvgProp = (typeof KEBAB_CASE_SVG_PROPS)[number];
/** The camelCase prop names that rename to a different DOM attribute name. */
type SvgCamelRenameKey = KebabCaseSvgProp | keyof typeof OTHER_SVG_RENAMES;
/** The kebab/namespaced DOM attribute names produced by the rename map. */
export type SvgKebabRenameTarget =
  | KebabCase<KebabCaseSvgProp>
  | (typeof OTHER_SVG_RENAMES)[keyof typeof OTHER_SVG_RENAMES];

/**
 * SINGLE-CONVENTION PUBLIC SURFACE: every SVG passthrough prop has exactly ONE
 * accepted spelling — the recharts camelCase name (`strokeWidth`), matching
 * recharts' `filterProps`. The kebab DOM spellings (`stroke-width`) are NOT
 * accepted as component props; they exist only on the rendered DOM output.
 *
 * `CamelSvgAttributes` is the camel vocabulary (minus `className` — this port's
 * components own `class`); `CamelSvgProps<Base>` grafts it onto a Solid
 * `JSX.*SVGAttributes` base while stripping the kebab duplicates (keeping
 * Solid-native `class`, which the rename map targets but components re-own).
 *
 * Solid 2.0 RCs also type `data-*` attributes on every `JSX.*Attributes` base
 * as a `data-${string}` index signature. Component props here are closed
 * vocabularies (JSX never type-checks hyphenated names against them), and
 * keeping the index signature would make every shape-prop record that lacks it
 * (`BarShapeProps`, `PieSectorShapeProps`, …) unassignable to the default
 * shape components, so it is stripped along with the kebab duplicates.
 */
export type CamelSvgAttributes = {
  [K in Exclude<SvgCamelRenameKey, "className">]?: string | number;
};
type WithoutDataAttributeIndex<T> = {
  [K in keyof T as K extends `data-${string}` ? never : K]: T[K];
};
export type CamelSvgProps<Base> = WithoutDataAttributeIndex<
  Omit<Base, Exclude<SvgKebabRenameTarget, "class">>
> &
  CamelSvgAttributes;

/** The DOM attribute name for a (possibly camelCase) SVG prop key. */
export function toSvgAttributeName(key: string): string {
  return SVG_ATTRIBUTE_RENAMES.get(key) ?? key;
}

// Recognize ONLY the camelCase allowlist keys (single convention — recharts
// `filterProps` parity). Kebab DOM names are an OUTPUT format (see
// toSvgAttributeName), never an input convention; `aria-*` entries in the
// allowlist are canonically kebab in recharts and Solid alike and stay as-is.
const SVG_KEY_SET: ReadonlySet<string> = new Set([
  ...unchangedSvgKeys,
  ...SVG_ATTRIBUTE_RENAMES.keys(),
]);

export function isSvgElementPropKey(key: string): boolean {
  return SVG_KEY_SET.has(key);
}

// Returns a DOM-ready attribute record (kebab/namespaced names) — NOT keyed by the
// camelCase input keys, hence `Record<string, unknown>` rather than `Partial<T>`.
export function svgPropertiesNoEvents(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key in obj) {
    if (
      Object.prototype.hasOwnProperty.call(obj, key) &&
      (isSvgElementPropKey(key) || isDataAttribute(key))
    ) {
      result[toSvgAttributeName(key)] = obj[key];
    }
  }
  return result;
}

/**
 * Vendor-verbatim variant of {@link svgPropertiesNoEvents}: same allowlist
 * filter, but KEEPS the camelCase key names (recharts' filterProps returns
 * camel keys — React renders them; only OUR raw-DOM spreads need the rename).
 * Use when BUILDING a component-input/payload record (props fed to <Dot> /
 * <Rectangle> or handed to `shape`/`activeDot` render functions): the camel
 * keys are the public vocabulary, and the consuming component applies the
 * DOM rename itself.
 */
export function svgPropertiesNoEventsKeepCase(
  obj: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key in obj) {
    if (
      Object.prototype.hasOwnProperty.call(obj, key) &&
      (isSvgElementPropKey(key) || isDataAttribute(key))
    ) {
      result[key] = obj[key];
    }
  }
  return result;
}

/**
 * Picks the SVG properties off component props, with camelCase keys.
 * Reads only those: copying the props first would read `children`, and create them again.
 */
export function pickSvgPropertiesKeepCase(props: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(props)
      .filter((key) => isSvgElementPropKey(key) || isDataAttribute(key))
      .map((key): [string, unknown] => [key, Reflect.get(props, key)]),
  );
}

/** Keep-case twin of {@link svgPropertiesNoEventsFromUnknown}. */
export function svgPropertiesNoEventsFromUnknownKeepCase(
  input: unknown,
): Record<string, unknown> | null {
  if (input == null) {
    return null;
  }
  if (typeof input === "object" && !Array.isArray(input)) {
    return svgPropertiesNoEventsKeepCase({ ...input });
  }
  return null;
}

/**
 * Loosely-typed variant: filters SVG props out of an `unknown` input. Returns the
 * filtered props for a plain (non-array) object, and `null` for everything else.
 *
 * DEVIATION from recharts: recharts also accepts a React element here (via
 * `isValidElement` + `element.props`) so callers can pass `dot={<circle .../>}`.
 * Solid has no element-props introspection — a rendered Solid element is a DOM
 * node, not a `{ props }` data structure — so the element branch is deferred
 * until the Tier-2 "shape can be an element or a props object" pattern is
 * designed (ActiveShapeUtils). Element inputs currently fall through to `null`.
 */
export function svgPropertiesNoEventsFromUnknown(input: unknown): Record<string, unknown> | null {
  if (input == null) {
    return null;
  }
  if (typeof input === "object" && !Array.isArray(input)) {
    return svgPropertiesNoEvents({ ...input });
  }
  return null;
}
