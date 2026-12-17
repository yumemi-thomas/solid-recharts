import { createRoot, createSignal, untrack } from "solid-js";

// Not in recharts: React places the content of portals in the order it commits them, and Solid in the order
// its effects run. In one commit React puts a nested layer before the layer around it, and siblings in tree
// order; content from a later commit goes to the end. Here a commit is one update of Solid: the layers created
// in it are put in order together once it settles.

/** A ZIndexLayer that renders into a portal, as seen by the layers nested in it. */
export interface PortalRange {
  /** Marks where the layer sits in the tree. */
  readonly tree: Node;
  /** Text nodes at the start and the end of the layer's content in the portal. */
  readonly first: Node;
  readonly last: Node;
  /** The layer that this one is nested in, if it renders into a portal. */
  readonly parent: PortalRange | undefined;
}

interface PlacedRange {
  readonly range: PortalRange;
  /** The markers of Solid's Portal around the content, which go with it. */
  readonly start: Node;
  readonly end: Node;
}

function chain(range: PortalRange): ReadonlyArray<PortalRange> {
  const ranges: PortalRange[] = [];
  for (let r: PortalRange | undefined = range; r != null; r = r.parent) {
    ranges.unshift(r);
  }
  return ranges;
}

/** Whether React commits `a` before `b` when both mount in one commit. */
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

function documentOrder(a: PlacedRange, b: PlacedRange): number {
  return a.start.compareDocumentPosition(b.start) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

function commitOrder(a: PlacedRange, b: PlacedRange): number {
  if (commitsBefore(a.range, b.range)) {
    return -1;
  }
  return commitsBefore(b.range, a.range) ? 1 : documentOrder(a, b);
}

/** Moves the nodes from `first` to `last` before `anchor` (to the end for null). */
function moveBefore(element: Node, first: Node, last: Node, anchor: Node | null): void {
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

/**
 * The update in progress. Written when its layers are first put in order: a write is visible from the next flush,
 * so for the rest of this update the token still reads as its own, and the next update reads a new one.
 */
// Client-only: the server renders no portals.
const [updateToken, setUpdateToken] = createRoot(() => createSignal(0));
let advancedFrom: number | undefined;

/** Layers whose content is not in order yet, with the update that created them. */
const pendingRanges = new Map<PortalRange, number>();

/** The layers already in order, by the update that created them and by portal. */
const batches = new Map<number, Map<Node, PlacedRange[]>>();

/** Adds a layer created in this update. Returns a function that drops it, for a layer disposed before it settles. */
export function addPendingRange(range: PortalRange): () => void {
  const created = untrack(updateToken);
  pendingRanges.set(range, created);
  return () => {
    if (!pendingRanges.delete(range)) {
      return;
    }
    // The update's batch is done when its last waiting layer goes away.
    for (const other of pendingRanges.values()) {
      if (other === created) {
        return;
      }
    }
    batches.delete(created);
  };
}

/**
 * Puts the layers created in one update in the order React commits them, in each portal. Their content is at the
 * end of the portal, where Solid appended it; layers from earlier updates stay before. The content of a nested
 * Portal reaches the DOM one flush after the Portal around it, and joins the layers of its update then.
 */
export function placePendingRanges(): void {
  if (pendingRanges.size === 0) {
    return;
  }
  const token = untrack(updateToken);
  if (advancedFrom !== token) {
    advancedFrom = token;
    setUpdateToken(token + 1);
  }
  const changed: Array<{ group: PlacedRange[]; element: Node; batch: Map<Node, PlacedRange[]> }> =
    [];
  for (const [range, created] of pendingRanges) {
    const start = range.first.previousSibling ?? range.first;
    const end = range.last.nextSibling ?? range.last;
    const element = start.parentNode;
    if (element == null || end.parentNode !== element) {
      continue;
    }
    pendingRanges.delete(range);
    let batch = batches.get(created);
    if (batch == null) {
      batch = new Map();
      batches.set(created, batch);
    }
    let group = batch.get(element);
    if (group == null) {
      group = [];
      batch.set(element, group);
      changed.push({ group, element, batch });
    } else if (!changed.some((c) => c.group === group)) {
      changed.push({ group, element, batch });
    }
    group.push({ range, start, end });
  }
  for (const { group, element, batch } of changed) {
    // Layers of the update that were disposed since are no longer in the portal.
    const live = group.filter(
      (r) => r.start.parentNode === element && r.end.parentNode === element,
    );
    batch.set(element, live);
    if (live.length < 2) {
      continue;
    }
    const inDocument = [...live].sort(documentOrder);
    const committed = [...live].sort(commitOrder);
    const lastInDocument = inDocument.at(-1);
    if (lastInDocument != null && committed.some((r, i) => r !== inDocument[i])) {
      const after = lastInDocument.end.nextSibling;
      for (const r of committed) {
        moveBefore(element, r.start, r.end, after);
      }
    }
  }
  // Forget the updates that have no layer left to place.
  const waiting = new Set(pendingRanges.values());
  for (const created of batches.keys()) {
    if (!waiting.has(created)) {
      batches.delete(created);
    }
  }
}

/** How many updates still have layers held in order, for tests. */
export function heldBatchCount(): number {
  return batches.size;
}
