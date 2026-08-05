#!/usr/bin/env node
import { run } from "./commands/dispatch";

// Substituted from package.json by tsup at build time; the fallback is what a
// `bun run src/cli.ts` dev invocation reports.
declare const __ILLUMA_CLI_VERSION__: string;
const VERSION =
  typeof __ILLUMA_CLI_VERSION__ === "string" ? __ILLUMA_CLI_VERSION__ : "0.0.0-dev";

run(process.argv.slice(2), VERSION)
  .then((code) => {
    // Setting exitCode rather than calling process.exit lets buffered stdout
    // drain; exiting outright truncates a piped report at the pipe buffer.
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    process.stderr.write(`illuma: ${(error as Error).message}\n`);
    process.exitCode = 2;
  });
