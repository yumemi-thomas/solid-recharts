// Ported from recharts 3.11.3 src/util/resolveDefaultProps.tsx.
// Deviation: the result is a live view instead of a copy. Copying Solid props would read every one
// of them once (creating the `children`, and losing reactivity). Solid's own `merge(defaults, props)`
// is not the same: there an explicit `undefined` overrides the default.
import { merge } from "solid-js";

/**
 * Resolves optional defaults without changing the static shape of the input props:
 * a default applies while the prop is `undefined`. An explicit `null` is kept.
 *
 * Use this when defaults are selected dynamically and therefore cannot make particular
 * properties required at compile time.
 *
 * @param realProps props as provided by the user; stays reactive, and is not mutated
 * @param defaultProps defaults; a key with an `undefined` value is no default
 * @returns a view that reads from both
 */
export function resolvePartialDefaultProps<T extends object>(
  realProps: T,
  defaultProps: Partial<T>,
): T;
export function resolvePartialDefaultProps(realProps: object, defaultProps: object): object {
  const resolved: object = {};
  for (const [key, defaultValue] of Object.entries(defaultProps)) {
    if (defaultValue !== undefined) {
      Object.defineProperty(resolved, key, {
        configurable: true,
        enumerable: true,
        get: (): unknown => {
          const value: unknown = Reflect.get(realProps, key);
          return value === undefined ? defaultValue : value;
        },
      });
    }
  }
  return merge(realProps, resolved);
}

/**
 * Resolves the static default props of a component. All `undefined` values read as the default.
 *
 * @param realProps - the props object passed to the component by the user
 * @param defaultProps - the default props object defined in the component by Recharts
 * @returns a reactive view of the props with all the default props resolved
 */
export function resolveDefaultProps<T extends object, D extends Partial<T>>(
  realProps: T,
  defaultProps: D & DisallowExtraKeys<T, D>,
): RequiresDefaultProps<T, D>;
export function resolveDefaultProps(realProps: object, defaultProps: object): object {
  return resolvePartialDefaultProps(realProps, defaultProps);
}

/**
 * Helper type to extract the keys of T that are required.
 * It iterates through each key K in T. If Pick<T, K> cannot be assigned an empty object {},
 * it means K is required, so we keep K; otherwise, we discard it (never).
 * [keyof T] at the end creates a union of the kept keys.
 */
export type RequiredKeys<T> = {
  [K in keyof T]-?: object extends Pick<T, K> ? never : K;
}[keyof T];

/**
 * Helper type to extract the keys of T that are optional.
 * It iterates through each key K in T. If Pick<T, K> can be assigned an empty object {},
 * it means K is optional (or potentially missing), so we keep K; otherwise, we discard it (never).
 * [keyof T] at the end creates a union of the kept keys.
 */
export type OptionalKeys<T> = {
  [K in keyof T]-?: object extends Pick<T, K> ? K : never;
}[keyof T];

/**
 * Helper type to ensure keys of D exist in T.
 * For each key K in D, if K is also a key of T, keep the type D[K].
 * If K is NOT a key of T, map it to type `never`.
 * An object cannot have a property of type `never`, effectively disallowing extra keys.
 */
export type DisallowExtraKeys<T, D> = { [K in keyof D]: K extends keyof T ? D[K] : never };

/**
 * This type will take a source type `Props` and a default type `Defaults` and will return a new type
 * where all properties that are optional in `Props` but required in `Defaults` are made required in the result.
 * Properties that are required in `Props` and optional in `Defaults` will remain required.
 * Properties that are optional in both `Props` and `Defaults` will remain optional.
 *
 * This is useful for creating a type that represents the resolved props of a component with default props.
 */
export type RequiresDefaultProps<Props, Defaults extends Partial<Props>> =
  // Section 1: Properties that were already required in T.
  // We use Pick<T, RequiredKeys<T>> to select only the keys that were originally
  // required in T. Pick preserves their required status and original types.
  Pick<Props, RequiredKeys<Props>> &
    // Section 2: Properties that were optional in T BUT have a default specified in D.
    // These properties should become required in the resulting type.
    // - OptionalKeys<T>: Gets the union of keys that are optional in T.
    // - RequiredKeys<D>: Gets the keys that are required in the default props D.
    // - Extract<..., ...>: Finds the intersection of these two sets – the keys that are optional in T AND required in D.
    // - Pick<T, Extract<...>>: Selects these specific properties from T. At this stage, they still retain their original optional ('?') status from T.
    // - Required<...>: Wraps the picked properties, removing the '?' modifier and making them required. Their underlying type (e.g., `string | undefined`) remains unchanged.
    Required<Pick<Props, Extract<OptionalKeys<Props>, RequiredKeys<Defaults>>>> &
    // Section 3: Properties that were optional in T AND do NOT have a default in D.
    // These properties should remain optional.
    // - Exclude<OptionalKeys<T>, keyof D>: Finds the keys that are optional in T but are NOT present in D.
    // - Pick<T, Exclude<...>>: Selects these properties from T. Pick preserves their original optional status and types.
    Pick<Props, Exclude<OptionalKeys<Props>, keyof Defaults>>;
