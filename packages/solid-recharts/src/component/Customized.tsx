// Ported from recharts 3.11.3 src/component/Customized.tsx.
// Solid deviation: an element can't be cloned, so `component={<MyComponent />}` renders as it is.
import { createComponent, omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Layer } from "../container/Layer";
import { warn } from "../util/LogUtils";

export type CustomizedProps<P extends object = object> = P & {
  /**
   * Render your components directly, without Customized wrapper. Will be removed in 4.0
   * @deprecated
   * @example Before: `<Customized component={MyCustomComponent} />`
   * @example After: `<MyCustomComponent />`
   */
  component: ((props: P) => JSX.Element) | JSX.Element;
};

function omitComponent<P extends object>(props: CustomizedProps<P>): P;
function omitComponent(props: { component: unknown }): object {
  return omit(props, "component");
}

/**
 * Customized used to be necessary to render custom elements in Recharts 2.x.
 * All charts are able to render arbitrary elements anywhere, so it is no longer needed.
 *
 * @example Before: `<Customized component={MyCustomComponent} />`
 * @example After: `<MyCustomComponent />`
 *
 * @deprecated Just render your components directly. Will be removed in 4.0
 */
export function Customized<P extends object = object>(props: CustomizedProps<P>): JSX.Element {
  const rest = omitComponent(props);
  const child = (): JSX.Element => {
    const component = props.component;
    if (typeof component === "function") {
      return createComponent(component, rest);
    }
    if (component == null || typeof component !== "object") {
      warn(
        false,
        "Customized's props `component` must be an element or a function, but got %s.",
        typeof component,
      );
      return undefined;
    }
    return component;
  };
  return <Layer class="recharts-customized-wrapper">{child()}</Layer>;
}

Customized.displayName = "Customized";
