import type { ClassDeclaration, Node, VariableDeclaration } from "ts-morph";
import type { Diagnostic, GraphNode, NodeId, SourceLoc } from "../types";

/** Per-token facts the later passes need (provider precedence, missing-provider). */
export interface TokenMeta {
  readonly isMulti: boolean;
  readonly singleton: boolean;
  readonly hasDefaultFactory: boolean;
  /** The `new NodeToken('X', { factory })` factory function node, for edge scanning. */
  readonly defaultFactory?: Node;
  /** `{ global: true }` — identity is the global registry name, not the decl site. */
  readonly global: boolean;
}

/**
 * The indexed model of a project: the resolvable nodes plus the maps used to
 * resolve a referenced identifier back to the node it denotes (by declaration
 * site — see docs/ILLUMA_INTERNALS.md, "Token identity").
 */
export interface ProjectIndex {
  readonly nodes: Map<NodeId, GraphNode>;
  readonly classByDecl: Map<ClassDeclaration, NodeId>;
  readonly tokenByDecl: Map<VariableDeclaration, NodeId>;
  readonly tokenMeta: Map<NodeId, TokenMeta>;
  /**
   * Classes whose registration we cannot see (foreign decorator, ambient
   * declaration, `registerClassAsInjectable`). Unknown, not unregistered — never
   * report `i102`/`i200` for these.
   */
  readonly unclassifiableClasses: Set<ClassDeclaration>;
  /** Findings raised while indexing (e.g. `i600` global-token conflicts). */
  readonly diagnostics: Diagnostic[];
}

/** One dependency discovered at an inject call site. */
export interface InjectTarget {
  readonly to: NodeId;
  readonly optional: boolean;
  readonly self: boolean;
  readonly skipSelf: boolean;
  readonly at: SourceLoc;
}
