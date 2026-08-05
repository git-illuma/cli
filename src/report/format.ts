import type { AnalysisResult, NodeId } from "../types";

export function nameResolver(result: AnalysisResult): (id: NodeId) => string {
  return (id) => result.graph.nodes.get(id)?.displayName ?? id;
}

/**
 * Byte-identical to `InjectionError.circularDependency(...).message`, so CLI
 * output is indistinguishable from the runtime error. `displayNames` is the
 * closed path, e.g. `["NodeToken[_A]", "NodeToken[_B]", "NodeToken[_A]"]`.
 */
export function formatCycleMessage(displayNames: string[]): string {
  const first = displayNames[0] ?? "Unknown";
  return `[i401] Circular dependency detected while resolving "${first}":\n${displayNames.join(" -> ")}`;
}
