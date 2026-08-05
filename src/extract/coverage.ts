import type { Project, SourceFile } from "ts-morph";
import type { Diagnostic } from "../types";
import { isAnalyzedFile } from "./ast";
import { isIllumaSpecifier } from "./illuma";
import type { ProjectIndex } from "./types";

/**
 * "No problems found" over an empty index is the tool's worst failure mode: a
 * mistyped `--tsconfig` and a clean project produce identical green exits, and
 * no later pass can tell them apart — every one is driven by this empty index.
 *
 * Whether Illuma is imported at all decides between "you pointed us at the
 * wrong project" and "we could not read yours", so the message names it.
 */
export function coverageDiagnostics(project: Project, index: ProjectIndex): Diagnostic[] {
  if (index.nodes.size > 0) return [];

  const analyzed = project.getSourceFiles().filter(isAnalyzedFile);
  const importers = analyzed.filter(importsIlluma).length;
  const files = `${analyzed.length} file${analyzed.length === 1 ? "" : "s"}`;

  if (importers === 0) {
    return [
      {
        code: "no-coverage",
        severity: "warning",
        message: `Nothing analyzed: no "@illuma/core" import in any of the ${files} covered by this tsconfig.`,
        hint: "This is not a clean bill of health. Point --tsconfig at the project that uses Illuma.",
      },
    ];
  }

  return [
    {
      code: "no-coverage",
      severity: "warning",
      message: `Nothing analyzed: "@illuma/core" is imported by ${importers} of ${files}, but no injectable class or token was recognized.`,
      hint: "This is not a clean bill of health. Either the project declares no injectables yet, or the analyzer could not read how they are registered — check --tsconfig first, then report the registration style.",
    },
  ];
}

function importsIlluma(sf: SourceFile): boolean {
  return sf
    .getImportDeclarations()
    .some((decl) => isIllumaSpecifier(decl.getModuleSpecifierValue()));
}
