import { existsSync } from "node:fs";
import { Project } from "ts-morph";
import { isAnalyzedFile } from "../extract/ast";

/**
 * Goes through the tsconfig so the type checker is available: that is what lets
 * us emulate Illuma's by-reference token identity instead of matching names.
 *
 * Async by design — loading may become genuinely async (Phase 4 hybrid mode),
 * and keeping the boundary async now avoids an API break.
 */
// biome-ignore lint/suspicious/useAwait: async boundary kept stable for the Phase 4 hybrid mode.
export async function loadProject(tsConfigFilePath: string): Promise<Project> {
  if (!existsSync(tsConfigFilePath)) {
    throw new Error(`tsconfig not found at "${tsConfigFilePath}".`);
  }

  const project = new Project({
    tsConfigFilePath,
    skipAddingFilesFromTsConfig: false,
  });

  // An empty program means the config does not describe the code we were
  // pointed at. Every pass downstream would find nothing and report a clean
  // run, so fail here rather than emit a green report about no files.
  if (!project.getSourceFiles().some(isAnalyzedFile)) {
    throw new Error(
      `"${tsConfigFilePath}" matched no source files. Check its "include"/"files" and that it is the tsconfig of the project you meant to analyze.`,
    );
  }

  return project;
}
