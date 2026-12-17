// Recharts lists both phases explicitly. Derive the capture names from
// the same list at runtime and in the type, including onGotPointerCaptureCapture.
const pairedEvents = [
  "onCopy",
  "onCut",
  "onPaste",
  "onCompositionEnd",
  "onCompositionStart",
  "onCompositionUpdate",
  "onFocus",
  "onBlur",
  "onChange",
  "onBeforeInput",
  "onInput",
  "onReset",
  "onSubmit",
  "onInvalid",
  "onLoad",
  "onError",
  "onKeyDown",
  "onKeyPress",
  "onKeyUp",
  "onAbort",
  "onCanPlay",
  "onCanPlayThrough",
  "onDurationChange",
  "onEmptied",
  "onEncrypted",
  "onEnded",
  "onLoadedData",
  "onLoadedMetadata",
  "onLoadStart",
  "onPause",
  "onPlay",
  "onPlaying",
  "onProgress",
  "onRateChange",
  "onSeeked",
  "onSeeking",
  "onStalled",
  "onSuspend",
  "onTimeUpdate",
  "onVolumeChange",
  "onWaiting",
  "onAuxClick",
  "onClick",
  "onContextMenu",
  "onDoubleClick",
  "onDrag",
  "onDragEnd",
  "onDragEnter",
  "onDragExit",
  "onDragLeave",
  "onDragOver",
  "onDragStart",
  "onDrop",
  "onMouseDown",
  "onMouseMove",
  "onMouseOut",
  "onMouseOver",
  "onMouseUp",
  "onSelect",
  "onTouchCancel",
  "onTouchEnd",
  "onTouchMove",
  "onTouchStart",
  "onPointerDown",
  "onPointerMove",
  "onPointerUp",
  "onPointerCancel",
  "onPointerEnter",
  "onPointerLeave",
  "onPointerOver",
  "onPointerOut",
  "onGotPointerCapture",
  "onLostPointerCapture",
  "onScroll",
  "onWheel",
  "onAnimationStart",
  "onAnimationEnd",
  "onAnimationIteration",
  "onTransitionEnd",
] as const;

type PairedEvent = (typeof pairedEvents)[number];
export type EventKeysType =
  | PairedEvent
  | `${PairedEvent}Capture`
  | "dangerouslySetInnerHTML"
  | "onDblClick"
  | "onMouseEnter"
  | "onMouseLeave";

const EVENT_KEY_SET: ReadonlySet<string> = new Set([
  "dangerouslySetInnerHTML",
  "onDblClick",
  "onMouseEnter",
  "onMouseLeave",
  ...pairedEvents.flatMap((key) => [key, `${key}Capture`]),
]);

export function isEventKey(key: string): boolean {
  return EVENT_KEY_SET.has(key);
}

/** Solid names the handler of `dblclick` after the DOM event; recharts and React call it `onDoubleClick`. */
export function toDomEventKey(key: string): string {
  return key === "onDoubleClick" ? "onDblClick" : key;
}
