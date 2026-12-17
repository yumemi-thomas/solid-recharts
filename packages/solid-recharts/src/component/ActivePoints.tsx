// Ported from recharts 3.11.3 src/component/ActivePoints.tsx.
// Deviations: a custom `activeDot` is a render function, not an element (see ActiveDotType).
import { createMemo, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dot } from "../shape/Dot";
import { DotSymbol, getDotSymbol } from "../shape/DotSymbol";
import { Layer } from "../container/Layer";
import { useAppSelector } from "../state/hooks";
import { selectActiveTooltipIndex } from "../state/selectors/tooltipSelectors";
import { useActiveTooltipDataPoints } from "../hooks";
import type { ActiveDotProps, ActiveDotType, DataKey } from "../util/types";
import { adaptEventHandlers } from "../util/adaptEventHandlers";
import { svgPropertiesNoEventsFromUnknownKeepCase } from "../util/svgPropertiesNoEvents";
import { type ZIndexable, ZIndexLayer } from "../zIndex/ZIndexLayer";
import { DefaultZIndexes } from "../zIndex/DefaultZIndexes";
import { readEntryFill } from "../fill/fillDefinitions";
import { getActiveStyleOverrides } from "../theme/activeStyles";
import type { ColorStyles2D } from "../theme/themeFill";

export interface PointType {
  readonly x: number | null;
  readonly y: number | null;
  readonly value?: unknown;
  readonly payload?: unknown;
}

interface ActivePointProps {
  point: PointType;
  childIndex: number;
  /**
   * Different graphical elements have different opinion on what is their main color.
   * Sometimes stroke, sometimes fill, sometimes combination.
   */
  mainColor: string | undefined;
  activeDot: ActiveDotType;
  themedActiveStyles: ColorStyles2D | undefined;
  dataKey: DataKey<unknown> | undefined;
  clipPath?: string;
}

function ActivePoint(props: ActivePointProps): JSX.Element {
  const dotProps = createMemo<ActiveDotProps>(() => {
    const { payload, value, x, y } = props.point;
    return {
      index: props.childIndex,
      dataKey: props.dataKey,
      cx: x ?? undefined,
      cy: y ?? undefined,
      r: 4,
      // the active dot takes the fill of its data entry instead of the series color
      fill: readEntryFill(payload).color ?? props.mainColor ?? "none",
      strokeWidth: 2,
      stroke: "#fff",
      ...getActiveStyleOverrides(props.activeDot, props.themedActiveStyles, payload),
      payload,
      value,
      ...svgPropertiesNoEventsFromUnknownKeepCase(props.activeDot),
      ...adaptEventHandlers(props.activeDot),
    };
  });
  const customClass = (): string | undefined =>
    typeof props.activeDot === "object" && typeof props.activeDot.class === "string"
      ? props.activeDot.class
      : undefined;
  const renderDot = (): JSX.Element => {
    if (typeof props.activeDot === "function") {
      return props.activeDot(dotProps());
    }
    const symbol = getDotSymbol(props.activeDot);
    if (symbol != null) {
      return <DotSymbol {...dotProps()} type={symbol} class={customClass()} />;
    }
    return <Dot {...dotProps()} class={customClass()} />;
  };

  return (
    <Layer class="recharts-active-dot" clipPath={props.clipPath}>
      {renderDot()}
    </Layer>
  );
}

export interface ActivePointsProps extends ZIndexable {
  points: ReadonlyArray<PointType> | undefined;
  /**
   * Different graphical elements have different opinion on what is their main color.
   * Sometimes stroke, sometimes fill, sometimes combination.
   * `undefined` means that the color is not set, and the point will be transparent.
   */
  mainColor: string | undefined;
  itemDataKey: DataKey<unknown> | undefined;
  activeDot: ActiveDotType;
  themedActiveStyles?: ColorStyles2D;
  clipPath?: string;
}

/**
 * Renders the first series point matching the active tooltip payload.
 * Skips the point search when active dots are disabled or the active payload is empty.
 */
export function ActivePoints(props: ActivePointsProps): JSX.Element {
  // Disabled series need neither the index nor their own copy of the tooltip payload.
  return (
    <Show when={props.activeDot !== false}>
      <EnabledActivePoints {...props} />
    </Show>
  );
}

function EnabledActivePoints(props: ActivePointsProps): JSX.Element {
  const activeTooltipIndex = useAppSelector(selectActiveTooltipIndex);
  const activeDataPoints = useActiveTooltipDataPoints();

  const activePoint = createMemo((): PointType | undefined => {
    if (props.points == null) {
      return undefined;
    }
    const payloads = activeDataPoints();
    if (payloads == null || payloads.length === 0) {
      return undefined;
    }
    const point = props.points.find(({ payload }) => payloads.includes(payload));
    return point == null || point.x == null || point.y == null ? undefined : point;
  });

  return (
    <Show when={activePoint()}>
      {(point) => (
        <ZIndexLayer zIndex={props.zIndex ?? DefaultZIndexes.activeDot}>
          <ActivePoint
            point={point()}
            childIndex={Number(activeTooltipIndex())}
            mainColor={props.mainColor}
            dataKey={props.itemDataKey}
            activeDot={props.activeDot}
            themedActiveStyles={props.themedActiveStyles}
            clipPath={props.clipPath}
          />
        </ZIndexLayer>
      )}
    </Show>
  );
}
