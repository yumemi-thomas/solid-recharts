import { isDataAttribute, isSvgElementPropKey } from "./svgPropertiesNoEvents";

/**
 * Picks the SVG and `data-*` props of a graphical item that each of its shapes inherits, in camelCase.
 * Reads only those keys: copying component props would also read `children`, and create them again.
 * Leaves out `id` and `ref`, because they belong to a single element.
 *
 * @param props reactive props of the graphical item
 */
export function pickSvgProps(props: object): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(props)) {
    if (key !== "id" && key !== "ref" && (isSvgElementPropKey(key) || isDataAttribute(key))) {
      const value: unknown = Reflect.get(props, key);
      if (value !== undefined) {
        result[key] = value;
      }
    }
  }
  return result;
}
