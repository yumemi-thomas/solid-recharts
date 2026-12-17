// Ported from recharts 3.11.3 src/component/Dots.tsx.
//
// Solid deviations:
//   - `ReactUtils.isClipDot` (React-divergent) → an inline Solid prop check.
//   - `cloneElement`/`isValidElement` element path is dropped — custom dots are
//     render functions in Solid.
import { reuseEqualItems, shallowEqual } from "../util/ShallowEqual";
import { createMemo, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { type DotProps, DrawnDot, isDotDrawn } from "../shape/Dot";
import { DrawnDotSymbol, getDotSymbol, isDotSymbolDrawn } from "../shape/DotSymbol";
import { Layer } from "../container/Layer";
import { DataKey, DotItemDotProps, DotPoint, DotType, SymbolType } from "../util/types";
import { svgPropertiesAndEventsKeepCase } from "../util/svgPropertiesAndEvents";
import { type ZIndexable, ZIndexLayer } from "../zIndex/ZIndexLayer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import {
  getEntryStyleOverrides,
  getEntrySvgProps,
  type UnthemedColors,
} from "../theme/dataEntryStyles";

/** Solid-idiomatic replacement for ReactUtils.isClipDot. */
export function isClipDot(dot: DotType): boolean {
  if (dot && typeof dot === "object" && "clipDot" in dot) {
    return Boolean(dot.clipDot);
  }
  return true;
}

function shouldRenderDots(points: ReadonlyArray<DotPoint> | undefined, dot: DotType): boolean {
  if (points == null) {
    return false;
  }
  if (dot) {
    return true;
  }
  return points.length === 1;
}

export type DotsDotProps = Omit<DotProps, "cx" | "cy" | "index" | "dataKey" | "value" | "payload">;

export interface DotsProps extends ZIndexable {
  /** Points to render dots for. */
  points: ReadonlyArray<DotPoint>;
  /** Dot configuration — boolean, render function, props object, or a symbol name. */
  dot: DotType;
  /** Class for the dots layer (e.g. 'recharts-line-dots'). */
  class: string;
  /** Class for each individual dot (e.g. 'recharts-line-dot'). */
  dotClass: string;
  dataKey: DataKey<unknown> | undefined;
  /**
   * Base props spread onto each dot (from the parent line/area), in camelCase.
   * They must not include the `id` of the parent: it would be repeated on every dot.
   */
  baseProps: DotsDotProps;
  unthemedColors?: UnthemedColors;
  needClip?: boolean;
  clipPathId?: string;
}

const stringOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/**
 * One dot: the props a custom `dot` receives, the attributes of a built-in dot (the same, without the
 * points), and its class. The key is recharts' `dot-${i}`; it changes when the fill changes between a
 * color and a fill object, which changes the elements of the dot.
 */
type DotRow = {
  key: string;
  dotProps: DotItemDotProps;
  attributes: Omit<DotItemDotProps, "points">;
  class: string;
};

function dotRowsEqual(a: DotRow, b: DotRow): boolean {
  return (
    a.key === b.key &&
    a.class === b.class &&
    a.dotProps.points === b.dotProps.points &&
    shallowEqual(a.attributes, b.attributes)
  );
}

/** A custom dot: recharts calls the `dot` function again on each render, so it is called again when its props change. */
function CustomDot(props: {
  render: (dotProps: DotItemDotProps) => JSX.Element;
  dotProps: DotItemDotProps;
}): JSX.Element {
  return <>{props.render(props.dotProps)}</>;
}

export function Dots(props: DotsProps): JSX.Element {
  const layerClip = (): string | undefined =>
    props.needClip && props.clipPathId != null
      ? `url(#clipPath-${isClipDot(props.dot) ? "" : "dots-"}${props.clipPathId})`
      : undefined;
  const customDotProps = createMemo(() =>
    typeof props.dot === "object" ? svgPropertiesAndEventsKeepCase({ ...props.dot }) : undefined,
  );
  const renderCustomDot = (): ((dotProps: DotItemDotProps) => JSX.Element) | undefined => {
    const dot = props.dot;
    return typeof dot === "function" ? dot : undefined;
  };
  const symbol = (): SymbolType | undefined => getDotSymbol(props.dot);

  /*
   * The dots in one pass, as recharts' Dots renders them (Dots.tsx:118-145). A built-in dot that would
   * draw nothing is left out here, so each row draws its elements. A dot equal to the one with the same
   * key before is kept, so the dots that did not change are not updated: during an animation, the
   * points are new objects on each frame. Lazy, so that the values of the points are read only when
   * the dots are drawn.
   */
  const rows = createMemo<ReadonlyArray<DotRow>>(
    (previous) => {
      const points = props.points;
      const custom = renderCustomDot() != null;
      const dotSymbol = symbol();
      const option = props.dot;
      const optionClass = typeof option === "object" ? stringOf(option.class) : undefined;
      const next: DotRow[] = [];
      points.forEach((entry, index) => {
        const payload = entry.payload;
        const attributes: Omit<DotItemDotProps, "points"> = {
          r: 3,
          ...props.baseProps,
          ...getEntryStyleOverrides(payload, props.unthemedColors),
          // Dots are separate visual primitives; do not inherit the parent series opacity.
          fillOpacity: 1,
          ...customDotProps(),
          // SVG properties from the data entry win over the graphical item props and the `dot` option.
          ...getEntrySvgProps(payload),
          index,
          cx: entry.x ?? undefined,
          cy: entry.y ?? undefined,
          dataKey: props.dataKey,
          value: entry.value,
          payload,
        };
        if (
          !custom &&
          !(dotSymbol == null ? isDotDrawn(attributes) : isDotSymbolDrawn(attributes))
        ) {
          return;
        }
        const entryClass =
          payload != null && typeof payload === "object"
            ? (stringOf(Reflect.get(payload, "class")) ??
              stringOf(Reflect.get(payload, "className")))
            : undefined;
        next.push({
          key: `dot-${index}${typeof attributes.fill === "object" ? "-fill" : ""}`,
          dotProps: { ...attributes, points },
          attributes,
          class: [props.dotClass, entryClass, optionClass].filter(Boolean).join(" "),
        });
      });
      return reuseEqualItems(previous, next, dotRowsEqual);
    },
    { lazy: true },
  );

  /*
   * Only the kind of dot decides which elements there are: a new frame or new data updates the
   * attributes of the same elements, as React keeps the node of each index-keyed dot (Dots.tsx:138).
   */
  return (
    <Show when={shouldRenderDots(props.points, props.dot)}>
      <ZIndexLayer zIndex={props.zIndex ?? DefaultZIndexes.scatter}>
        <Layer class={props.class} clipPath={layerClip()}>
          <Show
            when={renderCustomDot()}
            fallback={
              <Show
                when={symbol()}
                fallback={
                  <For each={rows()} keyed={(row) => row.key}>
                    {(row) => <DrawnDot {...row().attributes} class={row().class} />}
                  </For>
                }
              >
                {(type) => (
                  <For each={rows()} keyed={(row) => row.key}>
                    {(row) => (
                      <DrawnDotSymbol {...row().attributes} type={type()} class={row().class} />
                    )}
                  </For>
                )}
              </Show>
            }
          >
            {(render) => (
              <For each={rows()} keyed={(row) => row.key}>
                {(row) => <CustomDot render={render()} dotProps={row().dotProps} />}
              </For>
            )}
          </Show>
        </Layer>
      </ZIndexLayer>
    </Show>
  );
}
