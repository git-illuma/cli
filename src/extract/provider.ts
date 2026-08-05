import { Node } from "ts-morph";
import type { Diagnostic, NodeId, SourceLoc } from "../types";
import { unwrapExpr } from "./ast";
import { resolveClassDeclaration, resolveTokenVarDecl } from "./illuma";
import type { ProjectIndex } from "./types";

/**
 * Provider shapes, as `NodeContainer.provide` and `extractProvider` see them.
 * Shared so the graph builder and the well-formedness pass cannot drift apart
 * about what counts as a provider.
 */

/** In the precedence order `extractProvider` checks them. */
export const IMPL_KEYS = ["value", "factory", "useClass", "alias"] as const;
export type ProviderKind = (typeof IMPL_KEYS)[number];

/** `implement` wraps the same four shapes in `{ provide: this, ...opts }`. */
export const WITH_METHODS = [
  "withValue",
  "withFactory",
  "withClass",
  "withAlias",
  "implement",
] as const;

export interface WithCallTarget {
  readonly tokenId: NodeId;
  readonly isMulti: boolean;
  readonly method: (typeof WITH_METHODS)[number];
}

export function withCallTarget(
  call: Node,
  index: ProjectIndex,
): WithCallTarget | undefined {
  if (!Node.isCallExpression(call)) return undefined;
  const expr = call.getExpression();
  if (!Node.isPropertyAccessExpression(expr)) return undefined;

  const method = expr.getName() as (typeof WITH_METHODS)[number];
  if (!WITH_METHODS.includes(method)) return undefined;

  const tokenDecl = resolveTokenVarDecl(expr.getExpression());
  const tokenId = tokenDecl && index.tokenByDecl.get(tokenDecl);
  if (!tokenId) return undefined;

  return {
    tokenId,
    isMulti: index.tokenMeta.get(tokenId)?.isMulti ?? false,
    method,
  };
}

export function isProvideCall(call: Node): boolean {
  if (!Node.isCallExpression(call)) return false;
  const expr = call.getExpression();
  return Node.isPropertyAccessExpression(expr) && expr.getName() === "provide";
}

export function provideArgs(call: Node): Node[] {
  if (!Node.isCallExpression(call)) return [];

  const out: Node[] = [];
  for (const raw of call.getArguments()) {
    const arg = unwrapExpr(raw);
    if (!arg) continue;
    if (Node.isArrayLiteralExpression(arg)) {
      for (const element of arg.getElements()) {
        const unwrapped = unwrapExpr(element);
        if (unwrapped) out.push(unwrapped);
      }
    } else out.push(arg);
  }
  return out;
}

/** Built in one place: the message must stay byte-identical to the runtime's. */
export function invalidCtorDiagnostic(node: Node, at: SourceLoc): Diagnostic {
  const name =
    resolveClassDeclaration(node)?.getName() ??
    (Node.isIdentifier(node) ? node.getText() : "(anonymous)");
  return {
    code: "i102",
    severity: "error",
    message: `Cannot use constructor for token "${name}". Please make sure to use @nodeInjectable() decorator`,
    at,
  };
}
