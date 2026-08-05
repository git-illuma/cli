import type { Cycle, DepGraph, GraphEdge, NodeId } from "../types";

/**
 * `defer` (injectDefer) and `async` (injectAsync*) are Illuma's sanctioned
 * cycle-breaking seams: the real edge resolves lazily AFTER bootstrap and never
 * enters the proto graph, so the runtime's cycle checker never sees it.
 * Reporting one by default would flag the prescribed fix for a cycle.
 *
 * See docs/ILLUMA_INTERNALS.md ("Defeaters" → injectDefer / async).
 */
function edgeParticipates(edge: GraphEdge, strict: boolean): boolean {
  if (strict) return true;
  return edge.kind !== "defer" && edge.kind !== "async";
}

/**
 * Finds dependency cycles in the graph.
 *
 * Mirrors `@illuma/core`'s resolver: on a back-edge to a node on the active
 * path, slice the path from that node's first occurrence — exactly like
 * `throwCircularDependencyCycle`. Unless `strict`, a cycle made entirely of
 * transparent (multi-member) nodes is dropped, matching `isNotTransparentProto`.
 *
 * NOTE: recursive DFS for readability. The core resolver is iterative to survive
 * very deep graphs; if stack depth becomes a problem, port to an explicit stack.
 */
export function findCycles(graph: DepGraph, strict = false): Cycle[] {
  const adjacency = new Map<NodeId, GraphEdge[]>();
  for (const id of graph.nodes.keys()) adjacency.set(id, []);
  for (const edge of graph.edges) {
    if (!edgeParticipates(edge, strict)) continue;
    // Edges into nodes we never discovered (missing providers) cannot form a
    // resolvable cycle; a separate "missing provider" pass reports those.
    if (!adjacency.has(edge.from) || !graph.nodes.has(edge.to)) continue;
    adjacency.get(edge.from)?.push(edge);
  }

  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<NodeId, number>();
  for (const id of adjacency.keys()) color.set(id, WHITE);

  const pathNodes: NodeId[] = [];
  const pathEdges: GraphEdge[] = []; // pathEdges[i] is the edge pathNodes[i] -> pathNodes[i+1]
  const indexOnPath = new Map<NodeId, number>();

  const cycles: Cycle[] = [];
  const seen = new Set<string>();

  const isTransparent = (id: NodeId): boolean =>
    graph.nodes.get(id)?.transparent ?? false;

  const record = (startIndex: number, backEdge: GraphEdge): void => {
    const nodes = pathNodes.slice(startIndex);
    if (!strict && nodes.every(isTransparent)) return;

    const key = rotationInvariantKey(nodes);
    if (seen.has(key)) return;
    seen.add(key);

    const edges = [...pathEdges.slice(startIndex), backEdge];
    cycles.push({ path: [...nodes, nodes[0] as NodeId], edges });
  };

  const visit = (id: NodeId): void => {
    color.set(id, GRAY);
    indexOnPath.set(id, pathNodes.length);
    pathNodes.push(id);

    for (const edge of adjacency.get(id) ?? []) {
      const next = edge.to;
      const nextColor = color.get(next);
      if (nextColor === GRAY) {
        record(indexOnPath.get(next) as number, edge);
      } else if (nextColor === WHITE) {
        pathEdges.push(edge);
        visit(next);
        pathEdges.pop();
      }
    }

    pathNodes.pop();
    indexOnPath.delete(id);
    color.set(id, BLACK);
  };

  for (const id of adjacency.keys()) {
    if (color.get(id) === WHITE) visit(id);
  }

  return cycles;
}

/**
 * Rotation-invariant key for a cycle's node set, so `[a,b,c]` and `[b,c,a]`
 * de-duplicate. Direction is preserved (so `a->b->a` and `a<-b<-a` differ).
 */
function rotationInvariantKey(nodes: NodeId[]): string {
  if (nodes.length === 0) return "";
  let minIndex = 0;
  for (let i = 1; i < nodes.length; i++) {
    if ((nodes[i] as string) < (nodes[minIndex] as string)) minIndex = i;
  }
  return [...nodes.slice(minIndex), ...nodes.slice(0, minIndex)].join(" -> ");
}
