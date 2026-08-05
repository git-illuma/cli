import { Node, type ObjectLiteralExpression, type Project, SyntaxKind } from "ts-morph";
import type { Diagnostic, GraphEdge, GraphNode, NodeId, SourceLoc } from "../types";
import {
  hasSpread,
  isAnalyzedSource,
  locOf,
  propValue,
  resolveObjectLiteral,
} from "./ast";
import {
  resolveClassDeclaration,
  resolveFunctionNode,
  resolveTokenVarDecl,
} from "./illuma";
import {
  IMPL_KEYS,
  isProvideCall,
  type ProviderKind,
  provideArgs,
  withCallTarget,
} from "./provider";
import { resolveTargetId } from "./resolve";
import { classInjectScopes, scanInjects } from "./scan";
import type { InjectTarget, ProjectIndex } from "./types";

export interface EdgeExtraction {
  readonly edges: GraphEdge[];
  /** Synthetic transparent nodes created for multi-token members. */
  readonly transparentNodes: GraphNode[];
  /** Node ids given a concrete implementation (a factory, value, class or alias). */
  readonly provided: Set<NodeId>;
  /** Tokens passed bare to `provide()` — declared, but not implemented. */
  readonly declared: Set<NodeId>;
  readonly diagnostics: Diagnostic[];
}

interface Ctx {
  readonly index: ProjectIndex;
  readonly edges: GraphEdge[];
  readonly transparentNodes: GraphNode[];
  readonly provided: Set<NodeId>;
  readonly declared: Set<NodeId>;
  readonly diagnostics: Diagnostic[];
}

function syncEdge(from: NodeId, t: InjectTarget): GraphEdge {
  return {
    from,
    to: t.to,
    kind: "sync",
    optional: t.optional,
    self: t.self,
    skipSelf: t.skipSelf,
    confidence: "scanned-static",
    at: t.at,
  };
}

function addMultiMember(
  ctx: Ctx,
  multiId: NodeId,
  targets: InjectTarget[],
  at: SourceLoc,
): void {
  const memberId = `${at.file}#multi-member@${at.line}:${at.column}->${multiId}`;
  ctx.transparentNodes.push({
    id: memberId,
    displayName: `(member of ${ctx.index.nodes.get(multiId)?.displayName ?? multiId})`,
    kind: "synthetic",
    isMulti: false,
    singleton: false,
    transparent: true,
    hasProvider: true,
    declaredAt: at,
  });
  ctx.edges.push({
    from: multiId,
    to: memberId,
    kind: "multi",
    optional: false,
    self: false,
    skipSelf: false,
    confidence: "declared",
    at,
  });
  for (const t of targets) ctx.edges.push(syncEdge(memberId, t));
}

function applyProvider(
  ctx: Ctx,
  tokenId: NodeId,
  isMulti: boolean,
  kind: ProviderKind,
  payload: Node | undefined,
  at: SourceLoc,
): void {
  ctx.provided.add(tokenId);

  if (kind === "value") {
    if (isMulti) addMultiMember(ctx, tokenId, [], at);
    return;
  }

  if (kind === "alias") {
    const otherId = resolveTargetId(payload, ctx.index);
    if (!otherId) return;
    if (otherId === tokenId) {
      ctx.diagnostics.push({
        code: "i201",
        severity: "error",
        message: `Token "${ctx.index.nodes.get(tokenId)?.displayName ?? tokenId}" cannot alias itself in a loop.`,
        nodes: [tokenId],
        at,
      });
      return;
    }
    ctx.edges.push({
      from: tokenId,
      to: otherId,
      kind: "alias",
      optional: false,
      self: false,
      skipSelf: false,
      confidence: "declared",
      at,
    });
    return;
  }

  // factory | useClass — edges are this provider's nodeInject targets.
  let scopes: Node[] = [];
  if (kind === "factory" && payload) {
    // Follow a factory passed by reference to its declaration; scanning the bare
    // identifier would find no calls and silently drop every dependency.
    scopes = [resolveFunctionNode(payload) ?? payload];
  }
  if (kind === "useClass") {
    const cls = resolveClassDeclaration(payload);
    if (cls) scopes = classInjectScopes(cls);
  }
  const { targets, diagnostics } = scanInjects(scopes, ctx.index);
  ctx.diagnostics.push(...diagnostics);

  if (isMulti) addMultiMember(ctx, tokenId, targets, at);
  else for (const t of targets) ctx.edges.push(syncEdge(tokenId, t));
}

/** `implement({ … })` is core's `{ provide: this, ...opts }` — the same shapes. */
function handleWithCall(ctx: Ctx, call: Node): void {
  if (!Node.isCallExpression(call)) return;
  const target = withCallTarget(call, ctx.index);
  if (!target) return;

  const { tokenId, isMulti, method } = target;
  const arg = call.getArguments()[0];

  if (method === "implement") {
    const opts = resolveObjectLiteral(arg);
    if (opts) applyImplKey(ctx, tokenId, isMulti, opts, locOf(call));
    return;
  }

  const kind: ProviderKind =
    method === "withValue"
      ? "value"
      : method === "withFactory"
        ? "factory"
        : method === "withClass"
          ? "useClass"
          : "alias";

  applyProvider(ctx, tokenId, isMulti, kind, arg, locOf(call));
}

function applyImplKey(
  ctx: Ctx,
  tokenId: NodeId,
  isMulti: boolean,
  obj: ObjectLiteralExpression,
  at: SourceLoc,
): void {
  for (const key of IMPL_KEYS) {
    const payload = propValue(obj, key);
    if (payload) {
      applyProvider(ctx, tokenId, isMulti, key, payload, at);
      return;
    }
  }

  // A spread can carry the implementation we just failed to find. Record the
  // token as provided so we never invent a missing provider for it, but claim
  // nothing about its edges.
  if (hasSpread(obj)) ctx.provided.add(tokenId);
}

function handleProviderObject(ctx: Ctx, obj: Node): void {
  if (!Node.isObjectLiteralExpression(obj)) return;
  const target = propValue(obj, "provide");
  if (!target) return;

  const tokenId = resolveTargetId(target, ctx.index);
  if (!tokenId) return;
  const isMulti = ctx.index.tokenMeta.get(tokenId)?.isMulti ?? false;

  applyImplKey(ctx, tokenId, isMulti, obj, locOf(obj));
}

/**
 * A bare class is a full provider; a bare token is only a *declaration*.
 * `provide(TOKEN)` builds a proto with no factory, which resolves only if the
 * token carries a default factory of its own and throws `notFound` otherwise.
 */
function handleBareProvideArgs(ctx: Ctx, call: Node): void {
  if (!isProvideCall(call)) return;

  for (const arg of provideArgs(call)) {
    const cls = resolveClassDeclaration(arg);
    if (cls) {
      const id = ctx.index.classByDecl.get(cls);
      if (id) ctx.provided.add(id);
      continue;
    }

    const tokenDecl = resolveTokenVarDecl(arg);
    const tokenId = tokenDecl && ctx.index.tokenByDecl.get(tokenDecl);
    if (tokenId) ctx.declared.add(tokenId);
  }
}

export function extractEdges(project: Project, index: ProjectIndex): EdgeExtraction {
  const ctx: Ctx = {
    index,
    edges: [],
    transparentNodes: [],
    provided: new Set(),
    declared: new Set(),
    diagnostics: [],
  };

  for (const [decl, from] of index.classByDecl) {
    const { targets, diagnostics } = scanInjects(classInjectScopes(decl), index);
    ctx.diagnostics.push(...diagnostics);
    for (const t of targets) ctx.edges.push(syncEdge(from, t));
  }

  for (const sourceFile of project.getSourceFiles()) {
    if (!isAnalyzedSource(sourceFile)) continue;
    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      handleWithCall(ctx, call);
      handleBareProvideArgs(ctx, call);
    }
    for (const obj of sourceFile.getDescendantsOfKind(
      SyntaxKind.ObjectLiteralExpression,
    )) {
      handleProviderObject(ctx, obj);
    }
  }

  // A token's own factory contributes edges when no explicit provider supersedes
  // it. It does NOT by itself make the token resolvable — that depends on the
  // token being declared or singleton, which `analyze()` decides.
  for (const [id, meta] of index.tokenMeta) {
    if (!meta.hasDefaultFactory || !meta.defaultFactory || ctx.provided.has(id)) continue;
    const { targets, diagnostics } = scanInjects([meta.defaultFactory], index);
    ctx.diagnostics.push(...diagnostics);
    for (const t of targets) ctx.edges.push(syncEdge(id, t));
  }

  return ctx;
}
