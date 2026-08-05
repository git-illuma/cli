import type { ClassDeclaration, Project } from "ts-morph";
import { SyntaxKind } from "ts-morph";
import type { GraphNode, NodeId } from "../types";
import {
  isAnalyzedSource,
  locOf,
  nodeIdOf,
  readBoolProp,
  resolveObjectLiteral,
} from "./ast";
import {
  isIllumaExport,
  isRegisterInjectableCall,
  makeCallName,
  resolveClassDeclaration,
  unwrapAlias,
} from "./illuma";

const INJECTABLE_DECORATORS = ["NodeInjectable", "Service", "Scoped"] as const;

export interface ClassIndex {
  readonly nodes: Map<NodeId, GraphNode>;
  /**
   * Keyed by *declaration*, so an aliased import or a `make*` wrapper resolves
   * through the type checker onto the SAME declaration → the same node.
   */
  readonly byDeclaration: Map<ClassDeclaration, NodeId>;
  /**
   * Registration invisible to us rather than absent. Reporting `i102` here would
   * be a false positive — treat as unknown, never as unregistered.
   */
  readonly unclassifiable: Set<ClassDeclaration>;
}

/**
 * `@Service` ⇒ singleton; `@Scoped`/`@NodeInjectable()` ⇒ not.
 *
 * `foreign` means a decorator we could not resolve to `@illuma/core`: it may be
 * a user factory delegating to `NodeInjectable()`, registering the class at
 * runtime without us seeing it.
 */
function classifyDecorated(decl: ClassDeclaration): {
  injectable: boolean;
  singleton: boolean;
  foreign: boolean;
} {
  let foreign = false;

  for (const dec of decl.getDecorators()) {
    const nameNode = dec.getNameNode();
    if (!isIllumaExport(nameNode, INJECTABLE_DECORATORS)) {
      foreign = true;
      continue;
    }

    const name = unwrapAlias(nameNode.getSymbol())?.getName() ?? dec.getName();
    if (name === "Service") return { injectable: true, singleton: true, foreign: false };
    if (name === "Scoped") return { injectable: true, singleton: false, foreign: false };

    const opts = resolveObjectLiteral(dec.getArguments()[0]);
    const singleton = opts ? readBoolProp(opts, "singleton") : false;
    return { injectable: true, singleton, foreign: false };
  }

  return { injectable: false, singleton: false, foreign };
}

function registerClass(
  index: ClassIndex,
  decl: ClassDeclaration,
  singleton: boolean,
): void {
  if (index.byDeclaration.has(decl)) return;
  const name = decl.getName() ?? "(anonymous)";
  const filePath = decl.getSourceFile().getFilePath();

  // Nested declarations (namespaces, function bodies) can repeat a name within
  // one file; disambiguate only then, so top-level ids keep their plain form.
  let id = nodeIdOf(filePath, name);
  if (index.nodes.has(id)) id = `${id}@${locOf(decl).line}`;

  index.nodes.set(id, {
    id,
    // Mirrors Illuma's token for a class: `new NodeToken('_' + ctor.name)`.
    displayName: `NodeToken[_${name}]`,
    kind: "class",
    isMulti: false,
    singleton,
    transparent: false,
    hasProvider: true,
    declaredAt: locOf(decl),
  });
  index.byDeclaration.set(decl, id);
}

/**
 * `getDescendantsOfKind` rather than `getClasses()`: a class declared inside a
 * namespace or function body is still a real injectable, and missing it produced
 * both dropped edges and false `i102` reports.
 */
export function indexInjectableClasses(project: Project): ClassIndex {
  const index: ClassIndex = {
    nodes: new Map(),
    byDeclaration: new Map(),
    unclassifiable: new Set(),
  };

  for (const sourceFile of project.getSourceFiles()) {
    if (!isAnalyzedSource(sourceFile)) continue;

    for (const cls of sourceFile.getDescendantsOfKind(SyntaxKind.ClassDeclaration)) {
      const { injectable, singleton, foreign } = classifyDecorated(cls);
      if (injectable) registerClass(index, cls, singleton);
      else if (foreign) index.unclassifiable.add(cls);
    }

    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      // make*(Ctor) — the injectable is the wrapped ctor; makeService ⇒ singleton.
      const name = makeCallName(call);
      if (name) {
        const target = resolveClassDeclaration(call.getArguments()[0]);
        if (target) registerClass(index, target, name === "makeService");
        continue;
      }

      // registerClassAsInjectable(Ctor, token) — the public decorator-free path.
      // We cannot recover the token's options, so treat the class as unknown
      // rather than claiming it was never registered.
      if (isRegisterInjectableCall(call)) {
        const target = resolveClassDeclaration(call.getArguments()[0]);
        if (target) index.unclassifiable.add(target);
      }
    }
  }

  return index;
}
