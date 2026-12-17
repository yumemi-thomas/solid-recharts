// Not a recharts file: the Solid counterpart of React's synthetic `onMouseEnter` / `onMouseLeave`.
//
// recharts binds its enter and leave handlers through React (RechartsWrapper.tsx:298-306, 442;
// Pie.tsx:1044-1045; Scatter.tsx:805-806; Funnel.tsx:489, 517), and React derives those events from
// `mouseover` / `mouseout` and their `relatedTarget`, not from the native `mouseenter` / `mouseleave`.
// That matters in a chart: Chromium sends no native `mouseleave` to the ancestors of an element that was
// inserted under the pointer (an active shape moved into a zIndex layer, the active dot), while it still
// sends `mouseout`. So an element here crosses its boundary on a `mouseover` / `mouseout` whose
// `relatedTarget` is outside of it, as in React.
//
// The native `mouseenter` / `mouseleave` are still handled, for an environment that sends only those
// (a test that fires `mouseenter`): a browser sends them right after the `mouseover` / `mouseout` of the
// same move, so each is dropped when that one already crossed the boundary.

type MouseHandler<E extends Event> = (event: E) => void;

/** The handlers to bind on the element whose boundary is watched. */
export type MouseBoundaryHandlers<E extends Event> = {
  onMouseOver: MouseHandler<E>;
  onMouseOut: MouseHandler<E>;
  onMouseEnter: MouseHandler<E>;
  onMouseLeave: MouseHandler<E>;
};

/**
 * The parent of a node in the component tree: Solid marks the top nodes of a Portal with their host, and
 * bubbles delegated events through it, as React bubbles events from a portal to its parent components.
 */
function logicalParent(node: Node): Node | null {
  const host: unknown = Reflect.get(node, "_$host");
  return host instanceof Node ? host : node.parentNode;
}

function containsLogically(element: Node, node: Node): boolean {
  for (let current: Node | null = node; current != null; current = logicalParent(current)) {
    if (current === element) {
      return true;
    }
  }
  return false;
}

/**
 * Whether the pointer crossed the boundary of the element: it comes from (or goes to) a node outside of it.
 * A node portaled from inside the element counts as inside, as in React: a hovered bar moves to the zIndex
 * layer of the active bar, out of the DOM element of its item.
 */
function crossesBoundary(event: MouseEvent): boolean {
  const element = event.currentTarget;
  const related = event.relatedTarget;
  return !(
    element instanceof Node &&
    related instanceof Node &&
    containsLogically(element, related)
  );
}

/**
 * The event a handler gets for an enter or leave derived from a `mouseover` / `mouseout`: the native
 * event, reporting the `type` of React's synthetic event (`mouseenter` / `mouseleave`). recharts keys the
 * throttling of the chart's external events by that type (`throttledEvents={['mouseenter']}`,
 * externalEventsMiddleware.ts), and a handler reading `event.type` sees what it sees in recharts.
 */
function isCallable(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

function withEventType<E extends MouseEvent>(event: E, type: "mouseenter" | "mouseleave"): E {
  if (event.type === type) {
    return event;
  }
  return new Proxy(event, {
    get(target, prop) {
      if (prop === "type") {
        return type;
      }
      const value: unknown = Reflect.get(target, prop);
      return isCallable(value) ? value.bind(target) : value;
    },
  });
}

/**
 * The elements of one graphical item. The pointer is over one of them at a time, so an element that is
 * entered again before the pointer left it (it was re-created under the pointer, or moved to the active
 * layer) reports no second enter, while entering another element of the item always reports one, as in
 * React, which keeps no state between two `mouseover`s.
 */
export type MouseBoundaryGroup = { entered: object | undefined };

export function createMouseBoundaryGroup(): MouseBoundaryGroup {
  return { entered: undefined };
}

/**
 * Calls `onEnter` when the pointer enters the element and `onLeave` when it leaves it.
 * Create it once per element, or per item whose element can be replaced.
 */
export function createMouseBoundary<E extends MouseEvent>(
  onEnter: MouseHandler<E>,
  onLeave: MouseHandler<E>,
  group: MouseBoundaryGroup = createMouseBoundaryGroup(),
): MouseBoundaryHandlers<E> {
  const self = {};
  let leftOnMouseOut = false;
  const enter = (event: E): void => {
    if (group.entered === self) {
      return;
    }
    group.entered = self;
    leftOnMouseOut = false;
    onEnter(withEventType(event, "mouseenter"));
  };
  const leave = (event: E): void => {
    if (group.entered === self) {
      group.entered = undefined;
    }
    onLeave(withEventType(event, "mouseleave"));
  };
  return {
    onMouseOver: (event) => {
      if (crossesBoundary(event)) {
        enter(event);
      }
    },
    onMouseEnter: (event) => {
      if (crossesBoundary(event)) {
        enter(event);
      }
    },
    onMouseOut: (event) => {
      if (crossesBoundary(event)) {
        leftOnMouseOut = true;
        leave(event);
      }
    },
    onMouseLeave: (event) => {
      if (leftOnMouseOut) {
        leftOnMouseOut = false;
        return;
      }
      if (crossesBoundary(event)) {
        leave(event);
      }
    },
  };
}

type ItemHandlers = {
  readonly [key: string]: ((event: never) => void) | undefined;
  readonly onMouseOver?: (event: Event) => void;
  readonly onMouseOut?: (event: Event) => void;
};

/**
 * Adds the boundary handlers of a graphical item's element to its other event handlers. A user's own
 * `onMouseOver` / `onMouseOut` runs first, as React runs `onMouseOut` before the `onMouseLeave` it
 * derives from the same event.
 */
export function withMouseBoundary<H extends ItemHandlers>(
  handlers: H,
  boundary: MouseBoundaryHandlers<MouseEvent>,
): Omit<H, keyof MouseBoundaryHandlers<MouseEvent>> & MouseBoundaryHandlers<Event> {
  const chain =
    (own: ((event: Event) => void) | undefined, next: MouseHandler<MouseEvent>) =>
    (event: Event): void => {
      own?.(event);
      if (event instanceof MouseEvent) {
        next(event);
      }
    };
  return {
    ...handlers,
    onMouseOver: chain(handlers.onMouseOver, boundary.onMouseOver),
    onMouseOut: chain(handlers.onMouseOut, boundary.onMouseOut),
    onMouseEnter: chain(undefined, boundary.onMouseEnter),
    onMouseLeave: chain(undefined, boundary.onMouseLeave),
  };
}

/**
 * One boundary per item index, for the items of a graphical item whose element moves to another layer
 * while it is active (an active shape renders in a zIndex layer): the element in the layer and the one it
 * replaces belong to the same item, so leaving one for the other is not a leave.
 *
 * @param onEnter called with the index of the item the pointer enters
 * @param onLeave called with the index of the item the pointer leaves
 * @param group the boundaries of the other items of the graphical item
 */
export function createItemMouseBoundaries(
  onEnter: (index: number, event: MouseEvent) => void,
  onLeave: (index: number, event: MouseEvent) => void,
  group: MouseBoundaryGroup,
): (index: number) => MouseBoundaryHandlers<MouseEvent> {
  const boundaries = new Map<number, MouseBoundaryHandlers<MouseEvent>>();
  return (index) => {
    const existing = boundaries.get(index);
    if (existing != null) {
      return existing;
    }
    const boundary = createMouseBoundary(
      (event: MouseEvent) => onEnter(index, event),
      (event: MouseEvent) => onLeave(index, event),
      group,
    );
    boundaries.set(index, boundary);
    return boundary;
  };
}
