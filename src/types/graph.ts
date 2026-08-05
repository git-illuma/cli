import type { SourceLoc } from "./source";

/**
 * Every field here models a specific Illuma runtime behaviour or a limit of
 * static analysis — read docs/ILLUMA_INTERNALS.md before changing one.
 */

/**
 * MUST be derived from the *declaration site* (module path + binding), NEVER
 * from the display name. Illuma identifies tokens by object reference: two
 * `new NodeToken('CONFIG')` in different modules are DISTINCT nodes, and one
 * token imported under different aliases is ONE node. Resolve identifiers
 * through the type checker before building this id.
 *
 * Format: `${normalizedFilePath}#${exportedOrLocalName}`.
 */
export type NodeId = string;

export type NodeKind =
  | "single" // new NodeToken<T>(...)
  | "multi" // new MultiNodeToken<T>(...)
  | "class" // @NodeInjectable/@Service/@Scoped/make* class -> `_<CtorName>`
  | "value" // value provider — a guaranteed leaf (no outgoing edges)
  | "synthetic"; // built-in (Injector, LifecycleRef) or tool-synthesized

export interface GraphNode {
  readonly id: NodeId;
  /** Mirrors Illuma's `toString()`, e.g. `NodeToken[CONFIG]`, `_UserService`. */
  readonly displayName: string;
  readonly kind: NodeKind;
  readonly isMulti: boolean;
  /** `@Service` / `singleton: true` — auto-materializes WITHOUT a provide(). */
  readonly singleton: boolean;
  /**
   * A multi-token *member*. Illuma's cycle check EXEMPTS these
   * (`isNotTransparentProto`), so a cycle made only of transparent nodes must
   * not be reported unless `strict`.
   */
  readonly transparent: boolean;
  /** Computed once in `analyze()`; the singleton/default-factory rules live there. */
  readonly hasProvider: boolean;
  readonly declaredAt?: SourceLoc;
}

export type EdgeKind =
  | "sync" // nodeInject(X) — resolved eagerly during bootstrap
  | "defer" // injectDefer(X) — lazy getter; runtime NEVER sees this edge
  | "async" // injectAsync/injectEntryAsync/injectGroupAsync — sub-container
  | "alias" // { provide: A, alias: B } — A resolves to B
  | "multi"; // a member contributed to a MultiNodeToken

/**
 * - `declared`: read from a provider literal.
 * - `scanned-static`: a literal inject call site whose token resolved. May
 *    over-count — a branch the runtime never takes still looks like an edge.
 * - `dynamic-unknown`: unresolved target. Surfaced as an opaque boundary, never
 *    as a hard cycle edge.
 */
export type Confidence = "declared" | "scanned-static" | "dynamic-unknown";

export interface GraphEdge {
  readonly from: NodeId;
  readonly to: NodeId;
  readonly kind: EdgeKind;
  readonly optional: boolean; // nodeInject(X, { optional: true })
  readonly self: boolean; // resolve only in the current container
  readonly skipSelf: boolean; // skip the current container, look upstream
  readonly confidence: Confidence;
  readonly at?: SourceLoc;
}

export interface DepGraph {
  readonly nodes: Map<NodeId, GraphNode>;
  readonly edges: GraphEdge[];
}

/** `path` is closed: `[a, b, c, a]`. */
export interface Cycle {
  readonly path: NodeId[];
  readonly edges: GraphEdge[];
}
