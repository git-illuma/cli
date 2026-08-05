import type { Node } from "ts-morph";
import type { NodeId } from "../types";
import { resolveClassDeclaration, resolveTokenVarDecl } from "./illuma";
import type { ProjectIndex } from "./types";

/** Undefined for dynamic targets — the caller treats those as opaque, not edges. */
export function resolveTargetId(
  node: Node | undefined,
  index: ProjectIndex,
): NodeId | undefined {
  const cls = resolveClassDeclaration(node);
  if (cls) {
    const id = index.classByDecl.get(cls);
    if (id) return id;
  }

  const tokenDecl = resolveTokenVarDecl(node);
  if (tokenDecl) {
    const id = index.tokenByDecl.get(tokenDecl);
    if (id) return id;
  }

  return undefined;
}
