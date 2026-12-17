// Ported from recharts 3.11.3 src/component/DefaultTooltipContent.tsx.
//
// The type half seeded the tooltip slice/selectors early; the component lands now.
// Deviations: `Payload` does NOT extend `Omit<SVGProps<SVGElement>, 'name'>`
// (the per-entry `formatter` is populated from the graphical items' `formatter`
// prop and wins over the prop-level one, per v3.9.1); `any` → `unknown`,
// `ReactNode` → `Element`, `CSSProperties` → `JSX.CSSProperties`; `className` →
// `class`, `clsx(...)` → `class={[...]}` array form (no clsx dep); `React.isValid-
// Element` check adapted for Solid renderer values.
import { For, Show, createMemo } from "solid-js";
import type { Element } from "solid-js";
import type { JSX } from "@solidjs/web";
import { isNullish, isNumOrStr } from "../util/DataUtils";
import { sortBy } from "../util/collectionUtils";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { DataKey, TooltipType } from "../util/types";
import type { TooltipPayload, TooltipPayloadEntry } from "../state/tooltipSlice";
import type { RechartsTheme, TextStyles } from "../theme/RechartsTheme";
import { useRechartsTheme } from "../theme/RechartsThemeContext";

export type ValueType = number | string | ReadonlyArray<number | string>;
export type NameType = number | string;

function defaultFormatter(value: ValueType | undefined): Element {
  return Array.isArray(value) && isNumOrStr(value[0]) && isNumOrStr(value[1])
    ? value.join(" ~ ")
    : value;
}

export type Formatter<TValue extends ValueType = ValueType, TName extends NameType = NameType> = (
  value: TValue | undefined,
  name: TName | undefined,
  item: Payload<TValue, TName>,
  index: number,
  payload: ReadonlyArray<Payload<TValue, TName>>,
) => [Element, TName] | Element;

export interface Payload<TValue extends ValueType = ValueType, TName extends NameType = NameType> {
  type?: TooltipType;
  color?: string;
  formatter?: Formatter<TValue, TName>;
  name?: TName;
  value?: TValue;
  unit?: Element;
  fill?: string;
  dataKey?: DataKey<unknown>;
  nameKey?: DataKey<unknown>;
  payload?: unknown;
  chartType?: string;
  stroke?: string;
  strokeDasharray?: string | number;
  strokeWidth?: number | string;
  class?: string;
  hide?: boolean;
  /** The id of the graphical item the data point belongs to. */
  graphicalItemId: string;
}

export type TooltipItemSorter<
  TValue extends ValueType = ValueType,
  TName extends NameType = NameType,
> = "dataKey" | "value" | "name" | ((item: Payload<TValue, TName>) => number | string | undefined);

export interface Props<TValue extends ValueType = ValueType, TName extends NameType = NameType> {
  separator?: string;
  wrapperClass?: string;
  labelClass?: string;
  formatter?: Formatter<TValue, TName>;
  contentStyle?: JSX.CSSProperties;
  itemStyle?: JSX.CSSProperties;
  labelStyle?: JSX.CSSProperties;
  labelFormatter?: (
    label: Element | Date,
    payload: ReadonlyArray<Payload<TValue, TName>>,
  ) => Element;
  label?: Element | Date;
  payload?: ReadonlyArray<Payload<TValue, TName>>;
  itemSorter?: TooltipItemSorter<TValue, TName>;
  accessibilityLayer?: boolean;
}

const legacyTooltipStyles = {
  // Deviation: recharts uses React CSSProperties (numbers auto-px); csstype (Solid
  // JSX.CSSProperties) requires explicit string lengths, so px values are spelled out.
  contentStyle: {
    margin: 0,
    padding: "10px",
    "background-color": "#fff",
    border: "1px solid #ccc",
    "white-space": "nowrap",
  },
  itemStyle: {
    display: "block",
    "padding-top": "4px",
    "padding-bottom": "4px",
    color: "#000",
  },
  labelStyle: {
    margin: 0,
  },
} as const satisfies NonNullable<RechartsTheme["tooltip"]>;

export const defaultDefaultTooltipContentProps = {
  separator: " : ",
  accessibilityLayer: false,
} as const satisfies Partial<Props>;

// recharts calls es-toolkit `compat/sortBy(array, itemSorter)` (DefaultTooltipContent.tsx:7,108-117)
// with a `@ts-expect-error`; the port's `sortBy` has the same semantics (nullish entries and criteria
// sort last) and types the string/function iteratee union.
function sortTooltipPayload(
  array: TooltipPayload,
  itemSorter: TooltipItemSorter | undefined,
): TooltipPayload {
  if (itemSorter == null) {
    return array;
  }
  return sortBy(array, [itemSorter]);
}

function isTextLabel(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isTextLabel);
  return (
    value == null ||
    value instanceof Date ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

/**
 * Rendered by default inside {@link Tooltip}. Provide your own via the Tooltip
 * `content` prop to customize.
 */
export const DefaultTooltipContent = (props: Props): JSX.Element => {
  const merged = resolveDefaultProps(props, defaultDefaultTooltipContentProps);

  const theme = useRechartsTheme();
  // A theme without tooltip styles leaves the tooltip unstyled; the legacy styles are for charts without a theme.
  const themeStyles = createMemo(
    (): {
      typography: TextStyles | undefined;
      tooltip: RechartsTheme["tooltip"];
    } => {
      const activeTheme = theme();
      return activeTheme == null
        ? { typography: undefined, tooltip: legacyTooltipStyles }
        : { typography: activeTheme.typography, tooltip: activeTheme.tooltip };
    },
  );

  const sortedPayload = createMemo<TooltipPayload>(() => {
    const payload = props.payload;
    if (payload && payload.length) {
      return sortTooltipPayload(payload, props.itemSorter);
    }
    return [];
  });

  const finalLabel = createMemo<Element>(() => {
    const label = props.label;
    if (isNullish(label)) return "";
    const payload = props.payload;
    const result =
      props.labelFormatter && payload != null ? props.labelFormatter(label, payload) : label;
    // Recharts stringifies the result after formatting. Keep renderer-owned
    // elements (including arrays containing JSX) intact.
    if (result == null || typeof result === "boolean" || result instanceof Date)
      return String(result);
    if (Array.isArray(result) && result.every(isTextLabel)) return result.join(",");
    return result;
  });

  // A child component (not an inline render fn) so the reactive prop reads happen
  // during its own render rather than in the <For> callback body — avoids
  // STRICT_READ_UNTRACKED (same pattern as Dots' DotRenderer).
  const TooltipItem = (itemProps: { entry: TooltipPayloadEntry; index: number }): JSX.Element => {
    const formattedEntry = createMemo<{ value: Element; name: Element } | null>(() => {
      const entry = itemProps.entry;
      if (!entry || entry.type === "none") {
        return null;
      }
      const finalFormatter: Formatter = entry.formatter || props.formatter || defaultFormatter;
      const formatted = finalFormatter(
        entry.value,
        entry.name,
        entry,
        itemProps.index,
        props.payload ?? [],
      );
      if (Array.isArray(formatted)) {
        return { value: formatted[0], name: formatted[1] };
      }
      if (formatted != null) {
        return { value: formatted, name: entry.name };
      }
      return null;
    });

    // Each entry is a new object on every move: read its parts through memos, so that only the parts that
    // changed update.
    const hasEntry = createMemo(() => formattedEntry() != null);
    const name = createMemo(() => formattedEntry()?.name);
    const value = createMemo(() => formattedEntry()?.value);
    const color = createMemo(() => itemProps.entry.color);
    const unit = createMemo(() => itemProps.entry.unit);

    const itemStyle = (): JSX.CSSProperties => ({
      ...themeStyles().typography,
      ...themeStyles().tooltip?.itemStyle,
      ...(color() ? { color: color() } : {}),
      ...props.itemStyle,
    });

    return (
      <Show when={hasEntry()}>
        <li class="recharts-tooltip-item" style={itemStyle()}>
          <Show when={isNumOrStr(name())}>
            <span class="recharts-tooltip-item-name">{name()}</span>
            <span class="recharts-tooltip-item-separator">{merged.separator}</span>
          </Show>
          <span class="recharts-tooltip-item-value">{value()}</span>
          <span class="recharts-tooltip-item-unit">{unit() || ""}</span>
        </li>
      </Show>
    );
  };

  const finalStyle = (): JSX.CSSProperties => ({
    ...themeStyles().typography,
    ...themeStyles().tooltip?.contentStyle,
    ...props.contentStyle,
  });
  const finalLabelStyle = (): JSX.CSSProperties => ({
    ...themeStyles().typography,
    ...themeStyles().tooltip?.labelStyle,
    ...props.labelStyle,
  });

  return (
    <div
      class={["recharts-default-tooltip", props.wrapperClass]}
      style={finalStyle()}
      role={merged.accessibilityLayer ? "status" : undefined}
      aria-live={merged.accessibilityLayer ? "assertive" : undefined}
    >
      <p class={["recharts-tooltip-label", props.labelClass]} style={finalLabelStyle()}>
        {finalLabel()}
      </p>
      <Show when={sortedPayload().length > 0}>
        <ul class="recharts-tooltip-item-list" style={{ padding: "0px", margin: "0px" }}>
          {/* Keyed by index, as recharts keys the items `tooltip-item-${i}`: each move builds new
              entries, and the items keep their nodes. */}
          <For each={sortedPayload()} keyed={false}>
            {(entry, i) => <TooltipItem entry={entry()} index={i} />}
          </For>
        </ul>
      </Show>
    </div>
  );
};
