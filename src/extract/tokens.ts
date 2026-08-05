import { Node, type Project, SyntaxKind, type VariableDeclaration } from "ts-morph";
import type { Diagnostic, GraphNode, NodeId } from "../types";
import {
  isAnalyzedSource,
  locOf,
  nodeIdOf,
  propValue,
  readBoolProp,
  resolveObjectLiteral,
} from "./ast";
import { illumaTokenCtor } from "./illuma";
import type { TokenMeta } from "./types";

export interface TokenIndex {
  readonly nodes: Map<NodeId, GraphNode>;
  readonly byDeclaration: Map<VariableDeclaration, NodeId>;
  readonly meta: Map<NodeId, TokenMeta>;
  readonly diagnostics: Diagnostic[];
}

type TokenCtor = "NodeToken" | "MultiNodeToken";

interface GlobalEntry {
  readonly ctor: TokenCtor;
  readonly id: NodeId;
}

/**
 * The registry name, NOT the declaration site. `NodeBaseImpl`'s constructor
 * returns the *existing* instance when the name is already registered (core
 * `api/token.ts`), so same-named global declarations are one runtime object.
 */
function globalIdOf(name: string): NodeId {
  return `@global#${name}`;
}

/** Core interpolates `constructor.name`, which is the Impl class, into `i600`. */
function runtimeClassName(ctor: TokenCtor): string {
  return `${ctor}Impl`;
}

/**
 * Only a string literal is usable: a computed name cannot be matched against
 * another declaration, so such a token keeps declaration-site identity.
 */
function tokenName(decl: VariableDeclaration): { name: string; literal: boolean } {
  const init = decl.getInitializer();
  const firstArg = Node.isNewExpression(init) ? init.getArguments()[0] : undefined;
  if (firstArg && Node.isStringLiteral(firstArg)) {
    return { name: firstArg.getLiteralValue(), literal: true };
  }
  return { name: decl.getName(), literal: false };
}

/**
 * Identity is the variable declaration, so two tokens with the same string name
 * are distinct nodes — **except** for `{ global: true }`, which the runtime
 * deduplicates by name on `globalThis`. Scans at any nesting depth: a token
 * declared inside a namespace or function body is still a real token.
 */
export function indexTokens(project: Project): TokenIndex {
  const index: TokenIndex = {
    nodes: new Map(),
    byDeclaration: new Map(),
    meta: new Map(),
    diagnostics: [],
  };

  const globals = new Map<string, GlobalEntry>();

  for (const sourceFile of project.getSourceFiles()) {
    if (!isAnalyzedSource(sourceFile)) continue;

    for (const decl of sourceFile.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
      const init = decl.getInitializer();
      const ctor = illumaTokenCtor(init);
      if (!ctor || !Node.isNewExpression(init)) continue;

      const isMulti = ctor === "MultiNodeToken";
      const { name, literal } = tokenName(decl);

      const opts = resolveObjectLiteral(init.getArguments()[1]);
      const singleton = opts ? readBoolProp(opts, "singleton") : false;
      const global = opts ? readBoolProp(opts, "global") : false;
      const defaultFactory = opts ? propValue(opts, "factory") : undefined;

      const existing = global && literal ? globals.get(name) : undefined;
      if (existing) {
        if (existing.ctor !== ctor) {
          index.diagnostics.push({
            code: "i600",
            severity: "error",
            message: `Global token "${name}" is already registered as ${runtimeClassName(existing.ctor)}; cannot redeclare it as ${runtimeClassName(ctor)}.`,
            nodes: [existing.id],
            at: locOf(decl),
          });
        }
        // The first registration wins at runtime, but "first" is module-evaluation
        // order, which we cannot see — our file order is unrelated. Rather than
        // let a filename decide the verdict, take the union of what any
        // declaration provides: a factory seen anywhere means the token resolves,
        // so we never invent a missing provider on the strength of file ordering.
        index.byDeclaration.set(decl, existing.id);
        mergeMeta(index, existing.id, singleton, defaultFactory);
        continue;
      }

      // Nested declarations can repeat a name within one file; disambiguate only
      // then, so top-level ids keep their plain `file.ts#NAME` form.
      let id =
        global && literal
          ? globalIdOf(name)
          : nodeIdOf(decl.getSourceFile().getFilePath(), decl.getName());
      if (index.nodes.has(id)) id = `${id}@${locOf(decl).line}`;

      index.nodes.set(id, {
        id,
        displayName: `${ctor}[${name}]`,
        kind: isMulti ? "multi" : "single",
        isMulti,
        singleton,
        transparent: false,
        hasProvider: false, // resolved by the provider pass
        declaredAt: locOf(decl),
      });
      index.byDeclaration.set(decl, id);
      index.meta.set(id, {
        isMulti,
        singleton,
        hasDefaultFactory: !!defaultFactory,
        defaultFactory,
        global,
      });

      if (global && literal) globals.set(name, { ctor, id });
    }
  }

  return index;
}

function mergeMeta(
  index: TokenIndex,
  id: NodeId,
  singleton: boolean,
  defaultFactory: Node | undefined,
): void {
  const meta = index.meta.get(id);
  if (!meta) return;

  index.meta.set(id, {
    ...meta,
    singleton: meta.singleton || singleton,
    hasDefaultFactory: meta.hasDefaultFactory || !!defaultFactory,
    defaultFactory: meta.defaultFactory ?? defaultFactory,
  });

  const node = index.nodes.get(id);
  if (node && singleton && !node.singleton) {
    index.nodes.set(id, { ...node, singleton: true });
  }
}
