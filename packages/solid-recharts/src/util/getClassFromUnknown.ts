// Ported from recharts 3.11.3 src/util/getClassNameFromUnknown.tsx.
// Deviation: the key is `class` (the port's prop name for `className`), and a missing class is
// `undefined`, which Solid's `class` array drops.
/** The `class` of a settings object (such as `tick={{ class: "x" }}`), if it is a string. */
export function getClassFromUnknown(u: unknown): string | undefined {
  return typeof u === "object" && u != null && "class" in u && typeof u.class === "string"
    ? u.class
    : undefined;
}
