import type { Project } from "ts-morph";
import type { GraphNode, NodeId } from "../types";
import { indexInjectableClasses } from "./classes";
import { indexTokens } from "./tokens";
import type { ProjectIndex } from "./types";

export function buildIndex(project: Project): ProjectIndex {
  const classes = indexInjectableClasses(project);
  const tokens = indexTokens(project);

  const nodes = new Map<NodeId, GraphNode>([...classes.nodes, ...tokens.nodes]);

  return {
    nodes,
    classByDecl: classes.byDeclaration,
    tokenByDecl: tokens.byDeclaration,
    tokenMeta: tokens.meta,
    unclassifiableClasses: classes.unclassifiable,
    diagnostics: tokens.diagnostics,
  };
}
