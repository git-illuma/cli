import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AnalysisResult, Diagnostic, EdgeKind } from "./types";

/** Shared fixture plumbing for the spec files. Not part of the published API. */

const fixturesDir = fileURLToPath(new URL("../test/fixtures/", import.meta.url));

/** Path to a fixture project's tsconfig, by directory name. */
export function tsconfigOf(fixture: string): string {
  return `${fixturesDir}${fixture}/tsconfig.json`;
}

/**
 * A node id as `analyze()` reports it. Ids are relative to the working
 * directory, so these only match when bun test runs from the package root.
 */
export function id(fixture: string, file: string, name: string): string {
  return `${join("test", "fixtures", fixture, file)}#${name}`;
}

export function withCode(diagnostics: Diagnostic[], code: string): Diagnostic[] {
  return diagnostics.filter((d) => d.code === code);
}

export function hasEdge(
  result: AnalysisResult,
  from: string,
  to: string,
  kind?: EdgeKind,
): boolean {
  return result.graph.edges.some(
    (e) => e.from === from && e.to === to && (!kind || e.kind === kind),
  );
}
