import type { DepGraph, Diagnostic, NodeId } from "../types";

/**
 * Tokens only. Provider sets are dynamic (conditional/looped/cross-module
 * `provide()`), so flagging an un-`provide()`d class would be a false-positive
 * magnet — and an empty MultiNodeToken resolves to `[]`, never `i400`. A
 * warning, not an error, for the same reason: a provider may be registered in a
 * way we cannot see.
 *
 * `withDefaultFactory` selects the advice. A token that already has a factory
 * was flagged *because* a factory alone does not resolve, so telling its author
 * to add one describes a fix that does not work.
 */
export function missingProviderDiagnostics(
  { edges, nodes }: DepGraph,
  withDefaultFactory: ReadonlySet<NodeId>,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  const referenced = new Set<NodeId>();
  for (const edge of edges) {
    if (!edge.optional) referenced.add(edge.to);
  }

  for (const id of referenced) {
    const node = nodes.get(id);
    if (!node) continue;

    if (node.kind !== "single") continue; // tokens only; multi resolves to []
    if (node.hasProvider) continue;

    diagnostics.push({
      code: "i400",
      severity: "warning",
      message: `No provider found for "${node.displayName}".`,
      hint: withDefaultFactory.has(id)
        ? "Its default factory is not enough on its own: declare the token with provide(TOKEN), or mark it { singleton: true }. Registering a provider or injecting with { optional: true } also works."
        : "Register a provider for it, give the token a default factory plus { singleton: true }, or inject it with { optional: true }.",
      nodes: [id],
      at: node.declaredAt,
    });
  }

  return diagnostics;
}
