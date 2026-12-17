// The register-while-mounted idiom: a component adds its settings to the chart
// store in an effect and removes them again when it unmounts.
//
// Solid 2.0 decides whether a cleanup may write by the scope the cleanup belongs
// to: an `onCleanup` of a component (or computation) is an owned scope, where a
// store write raises REACTIVE_WRITE_IN_OWNED_SCOPE, while a cleanup *returned* from
// an effect callback or from `onSettled` may write. An unregistration is an external
// transition on a store that outlives the component, so it goes through the latter.
// It still runs synchronously during disposal, which keeps selector state consistent
// within the same flush.
import { onSettled } from "solid-js";

/**
 * Runs `fn` (a store unregistration) when the calling component unmounts. Must be
 * called synchronously during component setup. A component disposed before it ever
 * settled has not run its effects either, so it has nothing to unregister.
 */
export function unregisterOnCleanup(fn: () => void): void {
  onSettled(() => fn);
}
