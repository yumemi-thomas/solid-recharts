// Ported from recharts 3.8.1 src/cartesian/getTicks.ts (commit 7a23854).
// Deviation: a tick's `value` is typed `unknown` here (recharts: `any`), so it is
// narrowed to `string | number` (via isNumOrStr, else String()) before being
// passed to getStringSize — behavior-equivalent for the normal string/number case.
import { CartesianTickItem, CartesianViewBoxRequired, Size } from "../util/types";
import { isNumOrStr, isNumber, mathSign } from "../util/DataUtils";
import { getStringSize } from "../util/DOMUtils";
import { Global } from "../util/Global";
import {
  getAngledTickWidth,
  getNumberIntervalTicks,
  getTickBoundaries,
  isVisible,
} from "../util/TickUtils";
import { getEquidistantPreserveEndTicks, getEquidistantTicks } from "./getEquidistantTicks";
import {
  CartesianAxisSettings,
  XAxisOrientation,
  YAxisOrientation,
} from "../state/cartesianAxisSlice";

export type Sign = 0 | 1 | -1;

function getTicksEnd(
  sign: Sign,
  boundaries: { start: number; end: number },
  getTickSize: (tick: CartesianTickItem, index: number) => number,
  ticks: ReadonlyArray<CartesianTickItem>,
  minTickGap: number,
): ReadonlyArray<CartesianTickItem> {
  // Only copy ticks that survive collision detection. Dense axes can reject
  // thousands of candidates before measuring even the next label.
  const result: CartesianTickItem[] = [];
  const len = ticks.length;

  const { start } = boundaries;
  let { end } = boundaries;

  for (let i = len - 1; i >= 0; i--) {
    const initialEntry = ticks[i];
    if (initialEntry == null) {
      continue;
    }
    let tickCoord = initialEntry.coordinate;
    let size: number | undefined;
    const getSize = (): number => {
      if (size === undefined) {
        size = getTickSize(initialEntry, i);
      }
      return size;
    };

    if (i === len - 1) {
      const gap = sign * (tickCoord + (sign * getSize()) / 2 - end);
      if (gap > 0) tickCoord -= gap * sign;
    }

    if (tickCoord != null && isVisible(sign, tickCoord, getSize, start, end)) {
      end = tickCoord - sign * (getSize() / 2 + minTickGap);
      result.push({ ...initialEntry, tickCoord, isShow: true });
    } else if (initialEntry.isShow) {
      result.push({ ...initialEntry, tickCoord });
    }
  }

  return result.reverse();
}

function getTicksStart(
  sign: Sign,
  boundaries: { start: number; end: number },
  getTickSize: (tick: CartesianTickItem, index: number) => number,
  ticks: ReadonlyArray<CartesianTickItem>,
  minTickGap: number,
  preserveEnd?: boolean,
): ReadonlyArray<CartesianTickItem> {
  const result: CartesianTickItem[] = [];
  const len = ticks.length;
  let last: CartesianTickItem | undefined;

  let { start, end } = boundaries;

  if (preserveEnd) {
    // Try to guarantee the tail is displayed.
    const tail = ticks[len - 1];
    if (tail != null) {
      const tailSize = getTickSize(tail, len - 1);
      const tailGap = sign * (tail.coordinate + (sign * tailSize) / 2 - end);
      const tickCoord = tailGap > 0 ? tail.coordinate - tailGap * sign : tail.coordinate;
      if (tickCoord != null && isVisible(sign, tickCoord, () => tailSize, start, end)) {
        end = tickCoord - sign * (tailSize / 2 + minTickGap);
        last = { ...tail, tickCoord, isShow: true };
      } else if (tail.isShow) {
        last = { ...tail, tickCoord };
      }
    }
  }

  const count = preserveEnd ? len - 1 : len;
  for (let i = 0; i < count; i++) {
    const initialEntry = ticks[i];
    if (initialEntry == null) {
      continue;
    }
    let tickCoord = initialEntry.coordinate;
    let size: number | undefined;
    const getSize = (): number => {
      if (size === undefined) {
        size = getTickSize(initialEntry, i);
      }
      return size;
    };

    if (i === 0) {
      const gap = sign * (tickCoord - (sign * getSize()) / 2 - start);
      if (gap < 0) tickCoord -= gap * sign;
    }

    if (tickCoord != null && isVisible(sign, tickCoord, getSize, start, end)) {
      start = tickCoord + sign * (getSize() / 2 + minTickGap);
      result.push({ ...initialEntry, tickCoord, isShow: true });
    } else if (initialEntry.isShow) {
      result.push({ ...initialEntry, tickCoord });
    }
  }

  if (last) result.push(last);
  return result;
}

export type GetTicksInput = {
  angle?: number;
  interval: CartesianAxisSettings["interval"] | undefined;
  minTickGap: number;
  orientation: XAxisOrientation | YAxisOrientation;
  tick: CartesianAxisSettings["tick"];
  tickFormatter?: CartesianAxisSettings["tickFormatter"];
  ticks: ReadonlyArray<CartesianTickItem> | null;
  unit?: CartesianAxisSettings["unit"];
  viewBox: CartesianViewBoxRequired;
};

export function getTicks(
  props: GetTicksInput,
  fontSize?: string,
  letterSpacing?: string,
): ReadonlyArray<CartesianTickItem> {
  const { tick, ticks, viewBox, minTickGap, orientation, interval, tickFormatter, unit, angle } =
    props;

  if (!ticks || !ticks.length || !tick) {
    return [];
  }

  if (isNumber(interval) || Global.isSsr) {
    return getNumberIntervalTicks(ticks, isNumber(interval) ? interval : 0) ?? [];
  }

  const sizeKey = orientation === "top" || orientation === "bottom" ? "width" : "height";
  const unitSize: Size =
    unit && sizeKey === "width"
      ? getStringSize(unit, { "font-size": fontSize, "letter-spacing": letterSpacing })
      : { width: 0, height: 0 };

  const getTickSize = (content: CartesianTickItem, index: number): number => {
    const raw: unknown =
      typeof tickFormatter === "function" ? tickFormatter(content.value, index) : content.value;
    const value: string | number = isNumOrStr(raw) ? raw : String(raw);
    // Recharts only supports angles when sizeKey === 'width'.
    const tickStyle = { "font-size": fontSize, "letter-spacing": letterSpacing };
    return sizeKey === "width"
      ? getAngledTickWidth(getStringSize(value, tickStyle), unitSize, angle)
      : getStringSize(value, tickStyle)[sizeKey];
  };

  const tick0 = ticks[0];
  const tick1 = ticks[1];
  const rawSign =
    ticks.length >= 2 && tick0 != null && tick1 != null
      ? mathSign(tick1.coordinate - tick0.coordinate)
      : 1;
  // mathSign returns `number`; narrow to the Sign union (its values are -1|0|1).
  const sign: Sign = rawSign > 0 ? 1 : rawSign < 0 ? -1 : 0;
  const boundaries = getTickBoundaries(viewBox, sign, sizeKey);

  if (interval === "equidistantPreserveStart") {
    return getEquidistantTicks(sign, boundaries, getTickSize, ticks, minTickGap);
  }
  if (interval === "equidistantPreserveEnd") {
    return getEquidistantPreserveEndTicks(sign, boundaries, getTickSize, ticks, minTickGap);
  }

  if (interval === "preserveStart" || interval === "preserveStartEnd") {
    return getTicksStart(
      sign,
      boundaries,
      getTickSize,
      ticks,
      minTickGap,
      interval === "preserveStartEnd",
    );
  }
  return getTicksEnd(sign, boundaries, getTickSize, ticks, minTickGap);
}
