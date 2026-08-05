import { relative } from "node:path";
import { Node, type ObjectLiteralExpression, type SourceFile } from "ts-morph";
import type { NodeId, SourceLoc } from "../types";

/**
 * ts-morph helpers with no Illuma knowledge.
 *
 * Core inspects provider objects with the `in` operator
 * (`provider/extractor.ts`), so `{ factory: fn }`, `{ factory }` and
 * `{ factory() {} }` are indistinguishable to it. Matching only
 * `PropertyAssignment` would reject the last two as malformed — a false
 * positive on code the runtime accepts.
 */

/** From the declaration site — never from the display name. */
export function nodeIdOf(filePath: string, name: string): NodeId {
  return `${relative(process.cwd(), filePath)}#${name}`;
}

export function locOf(node: Node): SourceLoc {
  const sf = node.getSourceFile();
  const { line, column } = sf.getLineAndColumnAtPos(node.getStart());
  return { file: relative(process.cwd(), sf.getFilePath()), line, column };
}

/** Also the denominator for coverage: zero such files means nothing was analyzed. */
export function isAnalyzedFile(sf: SourceFile): boolean {
  return !sf.isDeclarationFile() && !sf.getFilePath().includes("node_modules");
}

/**
 * A class from a dependency reaches us only as an ambient `declare class` in a
 * `.d.ts`, where TypeScript has already erased its decorators — so its
 * registration is unknowable, not absent.
 */
export function isAnalyzedSource(node: Node): boolean {
  return isAnalyzedFile(node.getSourceFile());
}

/**
 * Deliberately not ts-morph's `isFunctionLikeDeclaration`, which omits
 * `FunctionExpression` — that gap would let `const f = function () { … }` pass
 * as straight-line code, hiding a deferred `nodeInject` and mis-scoping
 * duplicate-provider detection.
 */
export function isFunctionLike(node: Node): boolean {
  return (
    Node.isArrowFunction(node) ||
    Node.isFunctionExpression(node) ||
    Node.isFunctionDeclaration(node) ||
    Node.isMethodDeclaration(node) ||
    Node.isConstructorDeclaration(node) ||
    Node.isGetAccessorDeclaration(node) ||
    Node.isSetAccessorDeclaration(node)
  );
}

/** Providers and inject options are routinely cast at the call site. */
export function unwrapExpr(node: Node | undefined): Node | undefined {
  let current = node;
  while (
    current &&
    (Node.isAsExpression(current) ||
      Node.isParenthesizedExpression(current) ||
      Node.isSatisfiesExpression(current) ||
      Node.isTypeAssertion(current) ||
      Node.isNonNullExpression(current))
  ) {
    current = current.getExpression();
  }
  return current;
}

/**
 * Follows one level of variable binding. Options are routinely hoisted
 * (`const OPTS = { … }; new NodeToken(n, OPTS)`); reading only inline literals
 * silently dropped `factory`, `singleton` and `global`, turning correct code
 * into a missing-provider report.
 */
export function resolveObjectLiteral(
  node: Node | undefined,
): ObjectLiteralExpression | undefined {
  const inner = unwrapExpr(node);
  if (inner && Node.isObjectLiteralExpression(inner)) return inner;

  for (const decl of inner?.getSymbol()?.getDeclarations() ?? []) {
    if (!Node.isVariableDeclaration(decl)) continue;
    const literal = unwrapExpr(decl.getInitializer());
    if (literal && Node.isObjectLiteralExpression(literal)) return literal;
  }
  return undefined;
}

/** `{ k: v }` → `v`, `{ k }` → the identifier, `{ k() {} }` → the method. */
export function propValue(obj: ObjectLiteralExpression, name: string): Node | undefined {
  const prop = obj.getProperty(name);
  if (!prop) return undefined;
  if (Node.isPropertyAssignment(prop)) return unwrapExpr(prop.getInitializer());
  if (Node.isShorthandPropertyAssignment(prop)) return prop.getNameNode();
  if (Node.isMethodDeclaration(prop)) return prop;
  return undefined;
}

/**
 * A spread makes the key set unknowable: `{ provide: T, ...impl }` may or may
 * not carry an implementation, so callers must treat the object as opaque.
 */
export function hasSpread(obj: ObjectLiteralExpression): boolean {
  return obj.getProperties().some((p) => Node.isSpreadAssignment(p));
}

/**
 * `{ singleton: someFlag }` reads as false — we cannot know the value, and
 * claiming `true` would suppress a real finding.
 */
export function readBoolProp(obj: ObjectLiteralExpression, name: string): boolean {
  return propValue(obj, name)?.getText() === "true";
}
