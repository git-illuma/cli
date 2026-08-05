import {
  type ClassDeclaration,
  Node,
  SyntaxKind,
  type Symbol as TsSymbol,
  type VariableDeclaration,
} from "ts-morph";
import { isFunctionLike } from "./ast";

/** Marker that identifies the DI package in a declaration's file path. */
const ILLUMA_PKG = "@illuma/core";

/** Whether a module specifier names the DI package or a subpath of it. */
export function isIllumaSpecifier(spec: string | undefined): boolean {
  return spec === ILLUMA_PKG || !!spec?.startsWith(`${ILLUMA_PKG}/`);
}
const MAKE_FNS = ["makeInjectable", "makeService", "makeScoped"] as const;
const TOKEN_CTORS = ["NodeToken", "MultiNodeToken"] as const;
const REGISTER_FN = ["registerClassAsInjectable"] as const;

/**
 * Resolve a symbol through import aliases to its "real" declaration symbol.
 * `import { nodeInject as inj }` → the symbol for `nodeInject`.
 */
export function unwrapAlias(symbol: TsSymbol | undefined): TsSymbol | undefined {
  if (!symbol) return undefined;
  try {
    return symbol.getAliasedSymbol() ?? symbol;
  } catch {
    return symbol;
  }
}

/** Whether the symbol's declarations physically live inside the Illuma package. */
function declaredInIlluma(symbol: TsSymbol): boolean {
  return symbol
    .getDeclarations()
    .some((decl) => decl.getSourceFile().getFilePath().includes(ILLUMA_PKG));
}

/**
 * Whether the binding was imported from `@illuma/core` by specifier.
 *
 * The path check alone is not enough: TypeScript resolves modules through
 * symlinks to their realpath, so in a workspace where `node_modules/@illuma/core`
 * links to `packages/core` no declaration path contains the package name. That
 * made every decorator, token and `nodeInject` invisible and the whole tool
 * report a clean run. The import specifier survives that resolution.
 */
function importedFromIlluma(symbol: TsSymbol | undefined): boolean {
  if (!symbol) return false;
  return symbol.getDeclarations().some((decl) => {
    const importDecl = decl.getFirstAncestorByKind(SyntaxKind.ImportDeclaration);
    return isIllumaSpecifier(importDecl?.getModuleSpecifierValue());
  });
}

/**
 * True if `node` (an identifier referencing an import) resolves to one of the
 * named exports of `@illuma/core`. Name-only matching would false-positive on a
 * user's own `nodeInject`; requiring the declaration to come from `@illuma/core`
 * guards that. This is how we know a call is *the* Illuma `nodeInject`.
 */
export function isIllumaExport(
  node: Node | undefined,
  names: readonly string[],
): boolean {
  if (!node) return false;
  const local = node.getSymbol();
  const symbol = unwrapAlias(local);
  if (!symbol) return false;
  if (!names.includes(symbol.getName())) return false;

  return declaredInIlluma(symbol) || importedFromIlluma(local);
}

/**
 * If `node` is a `new NodeToken(...)` / `new MultiNodeToken(...)` from Illuma,
 * return which constructor it is; otherwise undefined.
 */
export function illumaTokenCtor(
  node: Node | undefined,
): "NodeToken" | "MultiNodeToken" | undefined {
  if (!node || !Node.isNewExpression(node)) return undefined;
  const callee = node.getExpression();
  if (!isIllumaExport(callee, TOKEN_CTORS)) return undefined;
  const name = unwrapAlias(callee.getSymbol())?.getName();
  return name === "MultiNodeToken"
    ? "MultiNodeToken"
    : name === "NodeToken"
      ? "NodeToken"
      : undefined;
}

/**
 * Every declaration an expression can be traced to.
 *
 * A shorthand property's symbol is the *property*, not the value it refers to
 * (`{ provide, factory }`), so symbol declarations alone stop at the object
 * literal. The identifier's definition sites reach the binding itself.
 */
function declarationsOf(node: Node | undefined): Node[] {
  if (!node) return [];

  const declarations: Node[] = [
    ...(unwrapAlias(node.getSymbol())?.getDeclarations() ?? []),
  ];
  if (Node.isIdentifier(node)) {
    for (const definition of node.getDefinitionNodes()) {
      if (!declarations.includes(definition)) declarations.push(definition);
    }
  }
  return declarations;
}

/**
 * Resolve an expression to the `ClassDeclaration` it ultimately refers to,
 * following import aliases AND the decorator-free `makeInjectable`/`makeService`/
 * `makeScoped(Ctor)` wrappers (`const X = makeInjectable(_X)` → `_X`). Returns
 * undefined when the target is not a class (a token, or a dynamic value).
 */
export function resolveClassDeclaration(
  node: Node | undefined,
): ClassDeclaration | undefined {
  for (const decl of declarationsOf(node)) {
    if (Node.isClassDeclaration(decl)) return decl;

    // const X = makeInjectable(_X) — the injectable is the wrapped ctor.
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      if (
        init &&
        Node.isCallExpression(init) &&
        isIllumaExport(init.getExpression(), MAKE_FNS)
      ) {
        return resolveClassDeclaration(init.getArguments()[0]);
      }
    }
  }
  return undefined;
}

/**
 * Resolve an expression to the `const X = new NodeToken(...)` variable
 * declaration it refers to (following aliases). Returns undefined when the node
 * is not a token reference.
 */
export function resolveTokenVarDecl(
  node: Node | undefined,
): VariableDeclaration | undefined {
  for (const decl of declarationsOf(node)) {
    if (Node.isVariableDeclaration(decl) && illumaTokenCtor(decl.getInitializer())) {
      return decl;
    }
  }
  return undefined;
}

/**
 * The function body an expression denotes, so a factory passed by reference
 * (`{ provide: A, factory: makeA }`) can be scanned for its `nodeInject` calls
 * exactly like an inline closure. Without this the factory's dependencies —
 * and any cycle through them — are invisible.
 */
export function resolveFunctionNode(node: Node | undefined): Node | undefined {
  if (!node) return undefined;
  if (isFunctionLike(node)) return node;

  for (const decl of declarationsOf(node)) {
    if (Node.isFunctionDeclaration(decl)) return decl;
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      if (init && isFunctionLike(init)) return init;
    }
  }
  return undefined;
}

/** Which `make*` helper a call is (for singleton classification), or undefined. */
export function makeCallName(call: Node): string | undefined {
  if (!Node.isCallExpression(call)) return undefined;
  if (!isIllumaExport(call.getExpression(), MAKE_FNS)) return undefined;
  return unwrapAlias(call.getExpression().getSymbol())?.getName();
}

/** `registerClassAsInjectable(Ctor, token)` — the public decorator-free path. */
export function isRegisterInjectableCall(call: Node): boolean {
  return Node.isCallExpression(call) && isIllumaExport(call.getExpression(), REGISTER_FN);
}
