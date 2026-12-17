// Ported from recharts 3.11.3 src/util/getClassNameFromUnknown.tsx.
// Deviation: the key is `class` (the port's prop name for `className`), and a missing class is
// `undefined`, which Solid's `class` array drops.
/** The `class` of a settings object (such as `tick={{ class: "x" }}`), if it is a string. */
export function getClassFromUnknown(u: unknown): string | undefined {
  return typeof u === "object" && u != null && "class" in u && typeof u.class === "string"
    ? u.class
    : undefined;
}

/**
 * The class of a data entry, spelled `class` or `className` (data keeps recharts' shape; `class`
 * wins when both are set), if it is a string.
 */
export function getEntryClassFromUnknown(u: unknown): string | undefined {
  if (typeof u !== "object" || u == null) {
    return undefined;
  }
  const value =
    "class" in u && u.class != null ? u.class : "className" in u ? u.className : undefined;
  return typeof value === "string" ? value : undefined;
}
