import type { AnalysisResult } from "../types";
import { formatCycleMessage, nameResolver } from "./format";

export function renderHuman(result: AnalysisResult): string {
  const name = nameResolver(result);
  const blocks: string[] = [];

  for (const cycle of result.cycles) {
    blocks.push(formatCycleMessage(cycle.path.map(name)));
  }

  for (const d of result.diagnostics) {
    const where = d.at ? ` (${d.at.file}:${d.at.line}:${d.at.column})` : "";
    const hint = d.hint ? `\n  ${d.hint}` : "";
    blocks.push(`[${d.code}] ${d.severity}: ${d.message}${where}${hint}`);
  }

  if (blocks.length === 0) {
    const { size } = result.graph.nodes;
    return `No problems found. (${size} injectable node${size === 1 ? "" : "s"} analyzed)`;
  }

  return blocks.join("\n\n");
}
