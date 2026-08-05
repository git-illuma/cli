import type { Diagnostic } from "./diagnostics";
import type { Cycle, DepGraph } from "./graph";

export interface AnalysisResult {
  readonly graph: DepGraph;
  readonly cycles: Cycle[];
  readonly diagnostics: Diagnostic[];
}

/**
 * `analyze()` reports severities as it finds them and never promotes them —
 * whether a warning fails the process is the CLI's `--fail-on-warn`, not ours.
 */
export interface AnalyzeOptions {
  readonly tsconfig?: string;
  /** Reserved for entry-scoped analysis (Phase 2b). Accepted but not yet read. */
  readonly entry?: string[];
  /**
   * Also treat `defer`/`async` and transparent edges as cycle-forming. Off by
   * default because the runtime tolerates all three by design — `injectDefer`
   * is the *prescribed* fix for a cycle, so reporting it would flag the remedy.
   */
  readonly strict?: boolean;
}
