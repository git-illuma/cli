import type { AnalysisResult } from "../types";
import { formatCycleMessage, nameResolver } from "./format";

export function renderJson(result: AnalysisResult): string {
  const name = nameResolver(result);

  return JSON.stringify(
    {
      summary: {
        nodes: result.graph.nodes.size,
        edges: result.graph.edges.length,
        cycles: result.cycles.length,
        diagnostics: result.diagnostics.length,
      },
      cycles: result.cycles.map((cycle) => {
        const path = cycle.path.map(name);
        return { path, message: formatCycleMessage(path) };
      }),
      diagnostics: result.diagnostics,
    },
    null,
    2,
  );
}
