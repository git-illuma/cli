import { type ClassDeclaration, Node, SyntaxKind } from "ts-morph";
import type { Diagnostic } from "../types";
import {
  isAnalyzedSource,
  isFunctionLike,
  locOf,
  readBoolProp,
  resolveObjectLiteral,
} from "./ast";
import { isIllumaExport, resolveClassDeclaration } from "./illuma";
import { invalidCtorDiagnostic } from "./provider";
import { resolveTargetId } from "./resolve";
import type { InjectTarget, ProjectIndex } from "./types";

export interface ScanResult {
  readonly targets: InjectTarget[];
  readonly diagnostics: Diagnostic[];
}

/**
 * Field initializers, ctor parameter defaults and the ctor body.
 *
 * A field initialized *to* a function (`_lazy = () => nodeInject(Y)`) is not a
 * scope at all: the probe stores the closure without calling it, so the runtime
 * records no dependency. Accessor bodies are excluded for the same reason.
 */
export function classInjectScopes(cls: ClassDeclaration): Node[] {
  const scopes: Node[] = [];

  for (const member of cls.getInstanceProperties()) {
    if (!Node.isPropertyDeclaration(member)) continue;

    const init = member.getInitializer();
    if (init && !isFunctionLike(init)) scopes.push(init);
  }

  for (const ctor of cls.getConstructors()) {
    for (const param of ctor.getParameters()) {
      const init = param.getInitializer();
      if (init && !isFunctionLike(init)) scopes.push(init);
    }

    const body = ctor.getBody();
    if (body) scopes.push(body);
  }

  return scopes;
}

function callsIn(scope: Node) {
  const calls = scope.getDescendantsOfKind(SyntaxKind.CallExpression);
  // getDescendantsOfKind excludes the node itself, so a bare `= nodeInject(X)`
  // initializer (the call IS the scope) must be added explicitly.
  if (Node.isCallExpression(scope)) calls.unshift(scope);
  return calls;
}

/**
 * Illuma discovers a dependency only if the call fires during the probe's
 * synchronous construction, so a call parked inside an un-invoked closure is not
 * an edge — counting it produced false `i401` cycles.
 *
 * Conservative in one direction: an immediately-invoked closure does run, and we
 * skip it. Missing an edge is safer than inventing one.
 */
function evaluatedInScope(call: Node, scope: Node): boolean {
  if (call === scope) return true; // the scope IS the call, e.g. `x = nodeInject(Y)`

  let current = call.getParent();
  while (current && current !== scope) {
    if (isFunctionLike(current)) return false;
    current = current.getParent();
  }

  return true;
}

/**
 * Over-approximates by design: every call site on an evaluated path counts, even
 * on never-taken branches (docs/ILLUMA_INTERNALS.md, "SHAPE_SHIFTER").
 */
export function scanInjects(scopes: Node[], index: ProjectIndex): ScanResult {
  const targets: InjectTarget[] = [];
  const diagnostics: Diagnostic[] = [];

  for (const scope of scopes) {
    for (const call of callsIn(scope)) {
      if (!isIllumaExport(call.getExpression(), ["nodeInject"])) continue;
      if (!evaluatedInScope(call, scope)) continue;

      const args = call.getArguments();
      const to = resolveTargetId(args[0], index);
      if (!to) {
        const cls = resolveClassDeclaration(args[0]);
        if (cls && isUnregisteredClass(cls, index)) {
          diagnostics.push(invalidCtorDiagnostic(cls, locOf(call)));
        }
        continue; // dynamic / non-resolvable target — later phase
      }

      const opts = resolveObjectLiteral(args[1]);
      const optional = opts ? readBoolProp(opts, "optional") : false;
      const self = opts ? readBoolProp(opts, "self") : false;
      const skipSelf = opts ? readBoolProp(opts, "skipSelf") : false;

      if (self && skipSelf) {
        diagnostics.push({
          code: "i202",
          severity: "error",
          message: `Token "${index.nodes.get(to)?.displayName ?? to}" cannot use both 'self' and 'skipSelf' strategies.`,
          nodes: [to],
          at: locOf(call),
        });
      }

      targets.push({ to, optional, self, skipSelf, at: locOf(call) });
    }
  }

  return { targets, diagnostics };
}

/**
 * Only provable when we can see the whole class: one from a dependency arrives
 * as an ambient `declare class` with decorators erased, and one carrying an
 * unrecognised decorator may be registered by a user factory delegating to
 * `NodeInjectable()`. Both are unknown, not unregistered — reporting them would
 * fail CI on working code.
 */
export function isUnregisteredClass(cls: ClassDeclaration, index: ProjectIndex): boolean {
  if (index.classByDecl.has(cls)) return false;
  if (index.unclassifiableClasses.has(cls)) return false;
  return isAnalyzedSource(cls);
}
