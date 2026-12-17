// Ported from recharts 3.11.3 src/component/Tooltip.tsx.
//
// FIRST-LIGHT PORT — renders the floating tooltip box from the active payload.
// Deferred (documented): the <Cursor> highlight (task #19), cross-chart sync
// (useTooltipChartSynchronisation), per-entry custom `content` ELEMENT cloning
// (React.cloneElement has no Solid equivalent — a function `content` is supported,
// an element `content` is rendered as-is without prop injection). Solid
// deviations: the settings-dispatch useEffect →
// createEffect; React `createPortal` → `<Portal mount>`; selectors are read via
// useAppSelector accessors.
import { createEffect, createMemo, Show } from "solid-js";
import { JSX, Portal } from "@solidjs/web";
import {
  DefaultTooltipContent,
  NameType,
  Payload,
  Props as DefaultTooltipContentProps,
  ValueType,
} from "./DefaultTooltipContent";
import { TooltipBoundingBox } from "./TooltipBoundingBox";
import { TooltipCursor, CursorDefinition, isCursorDrawn } from "./Cursor";
import { selectChartName } from "../state/selectors/rootPropsSelectors";
import { getUniqPayload, UniqueOption } from "../util/payload/getUniqPayload";
import {
  AllowInDimension,
  AnimationDuration,
  Coordinate,
  EasingInput,
  type TooltipEventType,
} from "../util/types";
import { useViewBox } from "../context/chartLayoutContext";
import { useAccessibilityLayer } from "../context/accessibilityContext";
import { resolveDefaultProps } from "../util/resolveDefaultProps";
import { useElementSize } from "../util/useElementSize";
import { useTooltipPortal } from "../context/tooltipPortalContext";
import type { ActiveLabel } from "../synchronisation/types";
import { TooltipTrigger } from "../chart/types";
import { useAppSelector, useAppStore } from "../state/hooks";
import { TooltipIndex, TooltipPayload, TooltipPayloadEntry } from "../state/tooltipSlice";
import { AxisId } from "../state/cartesianAxisSlice";
import { selectTooltipEventType } from "../state/selectors/selectTooltipEventType";
import {
  selectActiveCoordinate,
  selectActiveLabel,
  selectIsTooltipActive,
  selectTooltipPayload,
} from "../state/selectors/tooltipSelectors";
import { useTooltipChartSynchronisation } from "../synchronisation/useChartSynchronisation";

export type TooltipContentProps<
  TValue extends ValueType = ValueType,
  TName extends NameType = NameType,
> = TooltipProps<TValue, TName> & {
  label?: ActiveLabel;
  payload: TooltipPayload;
  coordinate: Coordinate | undefined;
  active: boolean;
  accessibilityLayer: boolean;
  activeIndex: TooltipIndex | undefined;
};

export type ContentType<TValue extends ValueType = ValueType, TName extends NameType = NameType> =
  | JSX.Element
  | ((props: TooltipContentProps<TValue, TName>) => JSX.Element);

function defaultUniqBy(
  entry: Payload<ValueType, NameType>,
): Payload<ValueType, NameType>["dataKey"] {
  return entry.dataKey;
}

type PropertiesReadFromContext =
  | "active"
  | "payload"
  | "coordinate"
  | "label"
  | "accessibilityLayer";

export type TooltipProps<
  TValue extends ValueType = ValueType,
  TName extends NameType = NameType,
> = Omit<DefaultTooltipContentProps<TValue, TName>, PropertiesReadFromContext> & {
  active?: boolean;
  allowEscapeViewBox?: AllowInDimension;
  animationDuration?: AnimationDuration;
  animationEasing?: EasingInput;
  axisId?: AxisId;
  content?: ContentType<TValue, TName>;
  cursor?: CursorDefinition;
  defaultIndex?: number | TooltipIndex;
  filterNull?: boolean;
  includeHidden?: boolean;
  isAnimationActive?: boolean | "auto";
  offset?: number | Coordinate;
  payloadUniqBy?: UniqueOption<TooltipPayloadEntry>;
  portal?: HTMLElement | null;
  position?: Partial<Coordinate>;
  reverseDirection?: AllowInDimension;
  separator?: string;
  shared?: boolean;
  trigger?: TooltipTrigger;
  useTranslate3d?: boolean;
  wrapperStyle?: JSX.CSSProperties;
};

const emptyPayload: TooltipPayload = [];

export const defaultTooltipProps = {
  allowEscapeViewBox: { x: false, y: false },
  animationDuration: 400,
  animationEasing: "ease",
  axisId: 0,
  contentStyle: {},
  cursor: true,
  filterNull: true,
  includeHidden: false,
  isAnimationActive: "auto",
  itemSorter: "name",
  itemStyle: {},
  labelStyle: {},
  offset: 10,
  reverseDirection: { x: false, y: false },
  separator: " : ",
  trigger: "hover",
  useTranslate3d: false,
  wrapperStyle: {},
} as const satisfies Partial<TooltipProps>;

/**
 * A function `content` is called again whenever its props change, as React re-renders it. The
 * default content is created once and reads its props as they change, so its nodes stay, as React
 * keeps them (DefaultTooltipContent.tsx keys its items by index).
 */
function renderContent(
  content: ContentType | undefined,
  contentProps: () => TooltipContentProps,
  renderDefaultContent: () => JSX.Element,
): JSX.Element {
  if (typeof content === "function") {
    return content(contentProps());
  }
  if (content != null) {
    // Deviation: React clones the element and injects props; Solid has no
    // cloneElement, so a provided element renders as-is (prop injection is N/A
    // by design — use the function form for injected props).
    return content;
  }
  return renderDefaultContent();
}

/**
 * Displays a floating box with the active data values. For cartesian charts it
 * attaches to the categorical axis; the active point comes from mouse/keyboard
 * interaction or, before any interaction, from `defaultIndex`.
 */
export const Tooltip = (props: TooltipProps): JSX.Element => {
  const merged = resolveDefaultProps(props, defaultTooltipProps);
  const store = useAppStore();
  const viewBox = useViewBox();
  const accessibilityLayer = useAccessibilityLayer();
  const tooltipPortalFromContext = useTooltipPortal();

  const defaultIndexAsString = (): TooltipIndex | undefined =>
    typeof merged.defaultIndex === "number" ? String(merged.defaultIndex) : merged.defaultIndex;

  // Push the Tooltip's settings into the store so the interaction selectors can
  // read shared/trigger/axisId/active/defaultIndex.
  createEffect(
    () => ({
      shared: merged.shared,
      trigger: merged.trigger,
      axisId: merged.axisId,
      active: merged.active,
      defaultIndex: defaultIndexAsString(),
    }),
    (settings) => {
      store?.actions.tooltip.setTooltipSettingsState(settings);
    },
  );

  const tooltipEventType = useAppSelector((state) => selectTooltipEventType(state, merged.shared));
  const activeState = useAppSelector(
    (state) =>
      selectIsTooltipActive(state, tooltipEventType(), merged.trigger, defaultIndexAsString()),
    (a, b) => a.isActive === b.isActive && a.activeIndex === b.activeIndex,
  );
  const payloadFromState = useAppSelector((state) =>
    selectTooltipPayload(state, tooltipEventType(), merged.trigger, defaultIndexAsString()),
  );
  const labelFromState = useAppSelector((state) =>
    selectActiveLabel(state, tooltipEventType(), merged.trigger, defaultIndexAsString()),
  );
  const coordinate = useAppSelector((state) =>
    selectActiveCoordinate(state, tooltipEventType(), merged.trigger, defaultIndexAsString()),
  );

  const finalIsActive = (): boolean => merged.active ?? activeState()?.isActive ?? false;
  const finalLabel = (): ActiveLabel =>
    tooltipEventType() === "axis" ? labelFromState() : undefined;

  // Emit cross-chart tooltip sync events when this chart's active tooltip
  // changes (no-op unless a syncId is set). Mirrors recharts' Tooltip call.
  useTooltipChartSynchronisation(
    tooltipEventType,
    () => merged.trigger,
    coordinate,
    finalLabel,
    () => activeState()?.activeIndex ?? undefined,
    finalIsActive,
  );

  // Read once: an inline element is created again on every read of the prop.
  const content = createMemo(() => props.content);

  const finalPayload = createMemo<TooltipPayload>(() => {
    if (!finalIsActive()) {
      return emptyPayload;
    }
    const payload = payloadFromState() ?? emptyPayload;
    if (merged.filterNull && payload.length) {
      return getUniqPayload(
        payload.filter(
          (entry) => entry.value != null && (entry.hide !== true || merged.includeHidden),
        ),
        merged.payloadUniqBy,
        defaultUniqBy,
      );
    }
    return payload;
  });

  const [lastBoundingBox, updateBoundingBox] = useElementSize({
    box: "border-box",
    initialSize: { width: 0, height: 0 },
    observe: true,
    // Ignore 1px changes, which could otherwise loop: the size of the element changes the layout around it
    threshold: 1,
    get extraDependencies() {
      return [payloadFromState(), finalIsActive()];
    },
  });

  const portal = (): HTMLElement | null => props.portal ?? tooltipPortalFromContext();

  // recharts mounts the Cursor while the tooltip is active (Tooltip.tsx:441-449), and it draws nothing for the
  // items of most charts: it is mounted here only when it draws.
  const chartName = useAppSelector(selectChartName);
  const cursorEventType = (): TooltipEventType | undefined => {
    const eventType = tooltipEventType();
    return finalIsActive() &&
      eventType != null &&
      isCursorDrawn({
        cursor: merged.cursor,
        coordinate: coordinate(),
        tooltipEventType: eventType,
        chartName: chartName(),
      })
      ? eventType
      : undefined;
  };

  return (
    <>
      {/* The cursor is an SVG highlight (renders inline, NOT in the HTML portal),
          shown alongside the box while the tooltip is active. */}
      <Show when={cursorEventType()}>
        {(eventType) => (
          <TooltipCursor
            cursor={merged.cursor}
            tooltipEventType={eventType()}
            coordinate={coordinate()}
            payload={finalPayload()}
            index={activeState()?.activeIndex ?? undefined}
          />
        )}
      </Show>
      <Show when={viewBox() && tooltipEventType() && portal()}>
        {(mount) => {
          // Copy enumerable string keys only. Solid's merged props carry an internal
          // symbol, and reading an inline content element again would recreate it.
          const contentProps = createMemo((): TooltipContentProps => ({
            ...Object.fromEntries(
              Object.keys(merged).map((key): [string, unknown] => [
                key,
                key === "content" ? content() : Reflect.get(merged, key),
              ]),
            ),
            payload: finalPayload(),
            label: finalLabel(),
            active: finalIsActive(),
            activeIndex: activeState()?.activeIndex,
            coordinate: coordinate(),
            accessibilityLayer: accessibilityLayer(),
          }));
          return (
            <Portal mount={mount()}>
              <TooltipBoundingBox
                allowEscapeViewBox={merged.allowEscapeViewBox}
                animationDuration={merged.animationDuration}
                animationEasing={merged.animationEasing}
                isAnimationActive={merged.isAnimationActive}
                active={finalIsActive()}
                coordinate={coordinate()}
                hasPayload={finalPayload().length > 0}
                offset={merged.offset}
                position={merged.position}
                reverseDirection={merged.reverseDirection}
                useTranslate3d={merged.useTranslate3d}
                viewBox={viewBox() ?? { x: 0, y: 0, width: 0, height: 0 }}
                wrapperStyle={merged.wrapperStyle}
                lastBoundingBox={lastBoundingBox()}
                innerRef={updateBoundingBox}
                hasPortalFromProps={Boolean(props.portal)}
              >
                {renderContent(content(), contentProps, () => (
                  // Each prop is read from where it comes from, not from `contentProps`, which is a new
                  // object on every move.
                  <DefaultTooltipContent
                    separator={merged.separator}
                    contentStyle={merged.contentStyle}
                    itemStyle={merged.itemStyle}
                    labelStyle={merged.labelStyle}
                    wrapperClass={merged.wrapperClass}
                    labelClass={merged.labelClass}
                    formatter={merged.formatter}
                    labelFormatter={merged.labelFormatter}
                    label={finalLabel()}
                    payload={finalPayload()}
                    itemSorter={merged.itemSorter}
                    accessibilityLayer={accessibilityLayer()}
                  />
                ))}
              </TooltipBoundingBox>
            </Portal>
          );
        }}
      </Show>
    </>
  );
};
