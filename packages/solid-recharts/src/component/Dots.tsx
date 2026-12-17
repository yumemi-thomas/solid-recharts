// Ported from recharts 3.11.3 src/component/Dots.tsx.
//
// Solid deviations:
//   - `ReactUtils.isClipDot` (React-divergent) → an inline Solid prop check.
//   - `cloneElement`/`isValidElement` element path is dropped — custom dots are
//     render functions in Solid.
import { createMemo, For, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dot, type DotProps } from "../shape/Dot";
import { DotSymbol, getDotSymbol } from "../shape/DotSymbol";
import { Layer } from "../container/Layer";
import { DataKey, DotItemDotProps, DotPoint, DotType } from "../util/types";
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

interface DotItemProps {
  entry: DotPoint;
  index: number;
  points: ReadonlyArray<DotPoint>;
  dot: DotType;
  customDotProps: Record<string, unknown> | undefined;
  baseProps: DotsDotProps;
  unthemedColors: UnthemedColors | undefined;
  dataKey: DataKey<unknown> | undefined;
  dotClass: string;
}

const stringOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

// Renders one dot. Built as a component (invoked from the <For> JSX) so every
// `props.*` read happens in a tracking scope.
function DotItem(props: DotItemProps): JSX.Element {
  const dotProps = createMemo<DotItemDotProps>(() => ({
    r: 3,
    ...props.baseProps,
    ...getEntryStyleOverrides(props.entry.payload, props.unthemedColors),
    // Dots are separate visual primitives; do not inherit the parent series opacity.
    fillOpacity: 1,
    ...props.customDotProps,
    // SVG properties from the data entry win over the graphical item props and the `dot` option.
    ...getEntrySvgProps(props.entry.payload),
    index: props.index,
    cx: props.entry.x ?? undefined,
    cy: props.entry.y ?? undefined,
    dataKey: props.dataKey,
    value: props.entry.value,
    payload: props.entry.payload,
    points: props.points,
  }));

  const className = (): string => {
    const option = props.dot;
    const payload = props.entry.payload;
    const entryClass =
      payload != null && typeof payload === "object"
        ? (stringOf(Reflect.get(payload, "class")) ?? stringOf(Reflect.get(payload, "className")))
        : undefined;
    return [
      props.dotClass,
      entryClass,
      typeof option === "object" ? stringOf(option.class) : undefined,
    ]
      .filter(Boolean)
      .join(" ");
  };

  const renderDot = (): JSX.Element => {
    if (typeof props.dot === "function") {
      return props.dot(dotProps());
    }
    const symbol = getDotSymbol(props.dot);
    const attrs = omit(dotProps(), "index", "dataKey", "value", "payload", "points");
    return symbol == null ? (
      <Dot {...attrs} class={className()} />
    ) : (
      <DotSymbol {...attrs} type={symbol} class={className()} />
    );
  };

  return <>{renderDot()}</>;
}

export function Dots(props: DotsProps): JSX.Element {
  const layerClip = (): string | undefined =>
    props.needClip && props.clipPathId != null
      ? `url(#clipPath-${isClipDot(props.dot) ? "" : "dots-"}${props.clipPathId})`
      : undefined;
  const customDotProps = createMemo(() =>
    typeof props.dot === "object" ? svgPropertiesAndEventsKeepCase({ ...props.dot }) : undefined,
  );

  return (
    <Show when={shouldRenderDots(props.points, props.dot)}>
      <ZIndexLayer zIndex={props.zIndex ?? DefaultZIndexes.scatter}>
        <Layer class={props.class} clipPath={layerClip()}>
          {/* keyed={false} (index-keyed): during animation `points` is a fresh
            array with fresh point objects every frame; reference-keyed <For>
            would dispose+recreate every dot's DOM node per frame. Index-keying
            reuses the rows and only updates cx/cy reactively. */}
          <For each={props.points} keyed={false}>
            {(entry, i) => (
              <DotItem
                entry={entry()}
                index={i}
                points={props.points}
                dot={props.dot}
                customDotProps={customDotProps()}
                baseProps={props.baseProps}
                unthemedColors={props.unthemedColors}
                dataKey={props.dataKey}
                dotClass={props.dotClass}
              />
            )}
          </For>
        </Layer>
      </ZIndexLayer>
    </Show>
  );
}
