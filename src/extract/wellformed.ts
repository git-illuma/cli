import { Node, type Project, SyntaxKind } from "ts-morph";
import type { Diagnostic, NodeId, SourceLoc } from "../types";
import { hasSpread, isAnalyzedSource, isFunctionLike, locOf, propValue } from "./ast";
import { resolveClassDeclaration, resolveTokenVarDecl } from "./illuma";
import {
  IMPL_KEYS,
  invalidCtorDiagnostic,
  isProvideCall,
  provideArgs,
  withCallTarget,
} from "./provider";
import { resolveTargetId } from "./resolve";
import { isUnregisteredClass } from "./scan";
import type { ProjectIndex } from "./types";

/**
 * Failures the container raises while *registering* providers, before any
 * dependency graph exists. Mirrors `NodeContainer.provide` and `extractProvider`
 * in `@illuma/core`; codes and message shapes match `ERR_CODES`.
 */

interface ProviderSpec {
  readonly tokenId: NodeId;
  /**
   * Assigns a factory. A bare `provide(TOKEN)` only *declares* the token, and
   * core's registration rules treat the two differently.
   */
  readonly isImpl: boolean;
  readonly isMulti: boolean;
}

interface SiteContext {
  /** Nearest enclosing function, or the source file for a top-level site. */
  readonly root: Node;
  /** Inside an `if`/loop/`try`, so it may not execute on every run. */
  readonly conditional: boolean;
}

interface RegistrationState {
  hasFactory: boolean;
  declared: boolean;
  site: SiteContext;
}

function classNameOf(node: Node | undefined): string {
  const cls = resolveClassDeclaration(node);
  return cls?.getName() ?? node?.getText() ?? "(unknown)";
}

function isBadClassRef(node: Node | undefined, index: ProjectIndex): boolean {
  const cls = resolveClassDeclaration(node);
  return !!cls && isUnregisteredClass(cls, index);
}

/**
 * The receiver's resolved declaration. Sites we cannot attribute are skipped
 * rather than lumped together — duplicate detection is per-container, and there
 * is no topology model yet.
 */
function containerKeyOf(call: Node): string | undefined {
  if (!Node.isCallExpression(call)) return undefined;
  const expr = call.getExpression();
  if (!Node.isPropertyAccessExpression(expr)) return undefined;

  const decl = expr.getExpression().getSymbol()?.getDeclarations()?.[0];
  if (!decl) return undefined;
  const loc = locOf(decl);
  return `${loc.file}:${loc.line}:${loc.column}`;
}

/**
 * Two `provide()` calls both run only if they share an enclosing function and
 * neither hides behind a branch — otherwise the "duplicate" may be two arms of
 * an `if`, which the runtime never sees together.
 */
function siteContextOf(call: Node): SiteContext {
  let conditional = false;
  let current = call.getParent();

  while (current && !Node.isSourceFile(current)) {
    if (
      Node.isIfStatement(current) ||
      Node.isConditionalExpression(current) ||
      Node.isSwitchStatement(current) ||
      Node.isTryStatement(current) ||
      Node.isCatchClause(current) ||
      Node.isIterationStatement(current)
    ) {
      conditional = true;
    }
    if (isFunctionLike(current)) return { root: current, conditional };
    current = current.getParent();
  }

  return { root: call.getSourceFile(), conditional };
}

/** Two sites are comparable only when both certainly execute in the same run. */
function bothCertain(a: SiteContext, b: SiteContext): boolean {
  return a.root === b.root && !a.conditional && !b.conditional;
}

function inspectArg(
  arg: Node,
  index: ProjectIndex,
  diagnostics: Diagnostic[],
): ProviderSpec | undefined {
  const withCall = withCallTarget(arg, index);
  if (withCall) {
    return { tokenId: withCall.tokenId, isImpl: true, isMulti: withCall.isMulti };
  }

  if (Node.isObjectLiteralExpression(arg)) {
    const target = propValue(arg, "provide");
    if (!target) return undefined;

    if (isBadClassRef(target, index)) {
      diagnostics.push(invalidCtorDiagnostic(target, locOf(arg)));
      return undefined;
    }

    const implKey = IMPL_KEYS.find((k) => !!propValue(arg, k));

    // `extractProvider` throws when none of the four impl keys is present. A
    // spread may supply one invisibly, so only a spread-free object proves it.
    if (!implKey) {
      if (!hasSpread(arg)) {
        diagnostics.push({
          code: "i103",
          severity: "error",
          message: `Cannot use provider as it is neither a NodeToken nor MultiNodeToken nor a valid constructor.:\n${arg.getText()}`,
          at: locOf(arg),
        });
        return undefined;
      }
    } else if (implKey === "alias") {
      checkAliasTarget(propValue(arg, "alias"), index, locOf(arg), diagnostics);
    }

    const tokenId = resolveTargetId(target, index);
    if (!tokenId) return undefined;

    return {
      tokenId,
      isImpl: true,
      isMulti: index.tokenMeta.get(tokenId)?.isMulti ?? false,
    };
  }

  if (isBadClassRef(arg, index)) {
    diagnostics.push(invalidCtorDiagnostic(arg, locOf(arg)));
    return undefined;
  }
  const cls = resolveClassDeclaration(arg);
  if (cls) {
    const tokenId = index.classByDecl.get(cls);
    return tokenId ? { tokenId, isImpl: true, isMulti: false } : undefined;
  }

  // A bare token declares without implementing — the distinction the duplicate
  // state machine turns on.
  const tokenDecl = resolveTokenVarDecl(arg);
  const tokenId = tokenDecl && index.tokenByDecl.get(tokenDecl);
  if (!tokenId) return undefined;
  return {
    tokenId,
    isImpl: false,
    isMulti: index.tokenMeta.get(tokenId)?.isMulti ?? false,
  };
}

/**
 * `extractToken` is called with `isAlias = true` here, so a bad value surfaces
 * as `i200`, not `i102` — same value, different code, purely by position.
 */
function checkAliasTarget(
  payload: Node | undefined,
  index: ProjectIndex,
  at: SourceLoc,
  diagnostics: Diagnostic[],
): void {
  if (!isBadClassRef(payload, index)) return;

  diagnostics.push({
    code: "i200",
    severity: "error",
    message: `Invalid alias target "${classNameOf(payload)}". Alias must be a NodeToken, MultiNodeToken, or a class decorated with @NodeInjectable().`,
    at,
  });
}

/** `TOKEN.withAlias(X)` outside a provider object still needs a valid target. */
function checkWithAliasCall(
  call: Node,
  index: ProjectIndex,
  diagnostics: Diagnostic[],
): void {
  if (!Node.isCallExpression(call)) return;
  const expr = call.getExpression();
  if (!Node.isPropertyAccessExpression(expr) || expr.getName() !== "withAlias") return;
  checkAliasTarget(call.getArguments()[0], index, locOf(call), diagnostics);
}

/**
 * Mirrors `_registerSingleDeclaration` / `_assertSingleFactoryAssignable`:
 *
 * - implementation over an existing factory ⇒ duplicate;
 * - declaration over a factory-less declaration ⇒ duplicate;
 * - declaration *then* implementation ⇒ the supported split, never reported;
 * - declaration over an implemented token ⇒ a deliberate no-op.
 *
 * Multi tokens accumulate implementations by design, so only a repeated bare
 * declaration can duplicate there.
 */
function recordProviderSite(
  states: Map<string, RegistrationState>,
  key: string,
  spec: ProviderSpec,
  site: SiteContext,
): boolean {
  const prev = states.get(key);

  if (!prev) {
    states.set(key, { hasFactory: spec.isImpl, declared: !spec.isImpl, site });
    return false;
  }

  const duplicate = spec.isImpl
    ? !spec.isMulti && prev.hasFactory
    : prev.declared && !prev.hasFactory;

  prev.hasFactory = prev.hasFactory || spec.isImpl;
  prev.declared = prev.declared || !spec.isImpl;

  if (!duplicate) return false;
  // Only claim a duplicate when both registrations certainly run together.
  if (!bothCertain(prev.site, site)) return false;

  prev.site = site;
  return true;
}

export function wellformedDiagnostics(
  project: Project,
  index: ProjectIndex,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const states = new Map<string, RegistrationState>();

  for (const sourceFile of project.getSourceFiles()) {
    if (!isAnalyzedSource(sourceFile)) continue;

    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      checkWithAliasCall(call, index, diagnostics);
      if (!isProvideCall(call)) continue;

      const containerKey = containerKeyOf(call);
      const site = siteContextOf(call);

      for (const arg of provideArgs(call)) {
        const spec = inspectArg(arg, index, diagnostics);
        if (!spec || !containerKey) continue;

        const key = `${containerKey}|${spec.tokenId}`;
        if (!recordProviderSite(states, key, spec, site)) continue;

        diagnostics.push({
          code: "i100",
          severity: "error",
          message: `Duplicate provider for token "${index.nodes.get(spec.tokenId)?.displayName ?? spec.tokenId}" detected.`,
          nodes: [spec.tokenId],
          at: locOf(arg),
        });
      }
    }
  }

  return diagnostics;
}
