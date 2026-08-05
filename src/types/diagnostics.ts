import type { NodeId } from "./graph";
import type { SourceLoc } from "./source";

export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  /** Mirrors `@illuma/core` codes where one applies, e.g. `i401`. */
  readonly code: string;
  readonly severity: Severity;
  /**
   * Byte-identical to the runtime's `InjectionError` message for the same
   * condition, so CI output can be matched against a real crash. Advice with no
   * runtime counterpart belongs in {@link Diagnostic.hint}, not here.
   */
  readonly message: string;
  readonly hint?: string;
  readonly nodes?: NodeId[];
  readonly at?: SourceLoc;
}
