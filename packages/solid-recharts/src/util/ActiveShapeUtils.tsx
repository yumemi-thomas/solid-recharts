// Ported from recharts 3.8.1 src/util/ActiveShapeUtils.tsx (commit 7a23854).
//
// `<Shape>` renders a user-defined shape option in several forms: a function
// (render prop), a partial-props object (merged into the default shape), or a
// boolean/undefined (default shape). Deviations: the React-element option
// (cloneElement) is dropped — Solid has no cloneElement, and ActiveShape no longer
// includes the element constituent. The `<Layer>` is a plain `<g>` with the same class.
// `className`→`class`.
import type { JSX } from "@solidjs/web";
import { createMemo, Show, untrack } from "solid-js";
import type { ActiveShape, WithFillObject } from "./types";

type ShapeRenderer<PropsType> = (props: PropsType) => JSX.Element;

export type ShapeProps<PropsType extends object, ElementType extends SVGElement = SVGElement> = {
  option: ActiveShape<PropsType, ElementType> | undefined;
  DefaultShape: ShapeRenderer<PropsType>;
  shapeProps: PropsType;
  activeClass?: string;
  inactiveClass?: string;
};

/**
 * Merges the props of a shape option into the props of the default shape. The option wins.
 * An object option may set `fill` to a fill object: the default shapes paint those with their own definition.
 */
function mergeShapeProps<PropsType extends object>(
  option: Partial<PropsType> | WithFillObject<Partial<PropsType>>,
  props: PropsType,
): PropsType {
  return { ...props, ...option };
}

function getShapeIndex(shape: object): string | number | undefined {
  if (!("index" in shape)) {
    return undefined;
  }
  const { index } = shape;
  return typeof index === "number" || typeof index === "string" ? index : undefined;
}

function isActiveShape(shape: object): boolean {
  return "isActive" in shape && shape.isActive === true;
}

export function Shape<PropsType extends object, ElementType extends SVGElement = SVGElement>(
  props: ShapeProps<PropsType, ElementType>,
): JSX.Element {
  // Each caller passes one constant default shape, so it is read once, and rendered directly.
  const DefaultShape = untrack(() => props.DefaultShape);
  // A function option renders the shape on its own. Every other option renders the default shape,
  // so React keeps that element when the option changes between them (from the shape to an object
  // `activeShape` on hover): here the one default shape stays mounted and only its props change.
  const renderOption = createMemo(() => {
    const option = props.option;
    return typeof option === "function" && option !== DefaultShape ? option : undefined;
  });
  // Memoized: the spread below reads it once for each key, and `shapeProps` is usually built anew
  // on each read.
  const defaultShapeProps = createMemo((): PropsType => {
    const option = props.option;
    return option != null && typeof option === "object"
      ? mergeShapeProps(option, props.shapeProps)
      : props.shapeProps;
  });

  // The `<Layer className>` of recharts (ActiveShapeUtils.tsx:126-130): a plain group with that class.
  return (
    <g
      class={[
        "recharts-layer",
        isActiveShape(props.shapeProps)
          ? (props.activeClass ?? "recharts-active-shape")
          : (props.inactiveClass ?? "recharts-shape"),
      ]}
    >
      <Show when={renderOption()} fallback={<DefaultShape {...defaultShapeProps()} />}>
        {(render) => <>{render()(props.shapeProps, getShapeIndex(props.shapeProps))}</>}
      </Show>
    </g>
  );
}
