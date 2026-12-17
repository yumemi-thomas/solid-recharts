// Not in recharts: React places the content of portals in the order it commits them, and Solid in the order
// its effects run. On a first render React commits a nested layer before the layer around it, and siblings in
// tree order; content that mounts later goes to the end. The ranges of one task count as one first render.

/** A ZIndexLayer that renders into a portal, as seen by the layers nested in it. */
export interface PortalRange {
  /** Marks where the layer sits in the tree. */
  readonly tree: Node;
  /** Text nodes at the start and the end of the layer's content in the portal. */
  readonly first: Node;
  readonly last: Node;
  /** The layer that this one is nested in, if it renders into a portal. */
  readonly parent: PortalRange | undefined;
  readonly task: number;
}

let task = 0;
let taskEndScheduled = false;

/** The task number, which changes once the current task has ended. */
export function currentTask(): number {
  if (!taskEndScheduled) {
    taskEndScheduled = true;
    setTimeout(() => {
      task += 1;
      taskEndScheduled = false;
    }, 0);
  }
  return task;
}

function chain(range: PortalRange): ReadonlyArray<PortalRange> {
  const ranges: PortalRange[] = [];
  for (let r: PortalRange | undefined = range; r != null; r = r.parent) {
    ranges.unshift(r);
  }
  return ranges;
}

/** Whether React commits `a` before `b` when both mount in one render. */
export function commitsBefore(a: PortalRange, b: PortalRange): boolean {
  const chainA = chain(a);
  const chainB = chain(b);
  let i = 0;
  while (i < chainA.length && i < chainB.length && chainA[i] === chainB[i]) {
    i += 1;
  }
  const levelA = chainA[i];
  const levelB = chainB[i];
  if (levelA == null) {
    // `a` contains `b`, and a nested layer comes first.
    return false;
  }
  if (levelB == null) {
    return true;
  }
  return (
    (levelA.tree.compareDocumentPosition(levelB.tree) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}

/**
 * Holds the range of a ZIndexLayer for the layers nested in it. An item can hand it to children that it renders
 * outside of its layer, so that they count as nested, as they are in recharts.
 */
export interface PortalRangeHolder {
  range: PortalRange | undefined;
}

interface PlacedRange {
  readonly range: PortalRange;
  /** The markers of Solid's Portal around the content, which go with it. */
  readonly start: Node;
  readonly end: Node;
}

const rangesByElement = new WeakMap<Element, Set<PlacedRange>>();

/** Moves the nodes from `first` to `last` before `anchor`. */
function moveBefore(element: Element, first: Node, last: Node, anchor: Node | null): void {
  const nodes: Node[] = [];
  for (let node: Node | null = first; node != null; node = node.nextSibling) {
    nodes.push(node);
    if (node === last) {
      break;
    }
  }
  for (const node of nodes) {
    element.insertBefore(node, anchor);
  }
}

function documentOrder(a: PlacedRange, b: PlacedRange): number {
  return a.start.compareDocumentPosition(b.start) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

function commitOrder(a: PlacedRange, b: PlacedRange): number {
  if (commitsBefore(a.range, b.range)) {
    return -1;
  }
  return commitsBefore(b.range, a.range) ? 1 : documentOrder(a, b);
}

/**
 * Registers a range whose content is in `element`, and puts the ranges of its task in the order React commits
 * them. Returns a function that forgets the range.
 */
export function placeRange(element: Element, range: PortalRange): () => void {
  let ranges = rangesByElement.get(element);
  if (ranges == null) {
    ranges = new Set();
    rangesByElement.set(element, ranges);
  }
  const placed: PlacedRange = {
    range,
    start: range.first.previousSibling ?? range.first,
    end: range.last.nextSibling ?? range.last,
  };
  ranges.add(placed);
  const group = [...ranges].filter(
    (other) =>
      other.range.task === range.task &&
      other.start.parentNode === element &&
      other.end.parentNode === element,
  );
  const inDocument = [...group].sort(documentOrder);
  const committed = [...group].sort(commitOrder);
  const lastInDocument = inDocument.at(-1);
  if (lastInDocument != null && committed.some((r, i) => r !== inDocument[i])) {
    const after = lastInDocument.end.nextSibling;
    for (const r of committed) {
      moveBefore(element, r.start, r.end, after);
    }
  }
  const registered = ranges;
  return () => {
    registered.delete(placed);
  };
}
