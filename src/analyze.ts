import { buildIndex } from "./extract/build-index";
import { coverageDiagnostics } from "./extract/coverage";
import { extractEdges } from "./extract/edges";
import { wellformedDiagnostics } from "./extract/wellformed";
import { findCycles } from "./graph/cycles";
import { missingProviderDiagnostics } from "./graph/missing";
import { loadProject } from "./load/project";
import type {
  AnalysisResult,
  AnalyzeOptions,
  DepGraph,
  Diagnostic,
  GraphNode,
  NodeId,
} from "./types";

/**
 * A class referenced by several `useClass` providers is scanned once per
 * provider, so one call site yields the same diagnostic repeatedly — but the
 * container raises it once.
 */
function dedupe(diagnostics: Diagnostic[]): Diagnostic[] {
  const seen = new Set<string>();
  return diagnostics.filter((d) => {
    const at = d.at ? `${d.at.file}:${d.at.line}:${d.at.column}` : "";
    const key = `${d.code}|${at}|${d.message}`;

    if (seen.has(key)) return false;
    seen.add(key);

    return true;
  });
}

export async function analyze(options: AnalyzeOptions = {}): Promise<AnalysisResult> {
  const tsconfig = options.tsconfig ?? "./tsconfig.json";
  const strict = options.strict ?? false;

  const project = await loadProject(tsconfig);
  const index = buildIndex(project);
  const { edges, transparentNodes, provided, declared, diagnostics } = extractEdges(
    project,
    index,
  );

  const nodes = new Map<NodeId, GraphNode>(index.nodes);
  for (const node of transparentNodes) nodes.set(node.id, node);

  // Measured against the runtime: a token resolves without an explicit
  // implementation only via `provide(TOKEN)` (declares a proto that falls back
  // to `opts.factory`) or `{ singleton: true }` (auto-materializes one from the
  // same field). A default factory ALONE is not enough — `nodeInject` on an
  // unprovided, non-singleton token throws `notFound` however good its factory.
  // A class differs: its synthesized factory makes `@Service` resolve with no
  // `provide()` at all.
  for (const [id, node] of nodes) {
    const meta = index.tokenMeta.get(id);
    const selfResolving =
      !!meta?.hasDefaultFactory && (declared.has(id) || node.singleton);
    const hasProvider =
      provided.has(id) || (node.kind === "class" ? node.singleton : selfResolving);
    if (hasProvider !== node.hasProvider) nodes.set(id, { ...node, hasProvider });
  }

  const withDefaultFactory = new Set<NodeId>();
  for (const [id, meta] of index.tokenMeta) {
    if (meta.hasDefaultFactory) withDefaultFactory.add(id);
  }

  const graph: DepGraph = { nodes, edges };
  const cycles = findCycles(graph, strict);
  const missing = missingProviderDiagnostics(graph, withDefaultFactory);
  const wellformed = wellformedDiagnostics(project, index);
  const coverage = coverageDiagnostics(project, index);

  return {
    graph,
    cycles,
    diagnostics: dedupe([
      ...coverage,
      ...index.diagnostics,
      ...wellformed,
      ...diagnostics,
      ...missing,
    ]),
  };
}
