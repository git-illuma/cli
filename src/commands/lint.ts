import { parseArgs } from "node:util";
import { analyze, NotImplementedError, renderHuman, renderJson } from "../index";
import { write } from "./io";
import type { Command } from "./types";

const HELP = `
illuma lint — static analysis of an Illuma dependency-injection graph

USAGE
  illuma lint [options]

OPTIONS
  -h, --help              Show this help.
      --tsconfig <path>   Path to the target project's tsconfig.json. (default: ./tsconfig.json)
      --entry <path>      Reserved; entry-scoped analysis is not implemented yet.
      --strict            Also report cycles the runtime tolerates by design:
                          those closed only through multi-token members, and
                          (once modelled) through injectDefer/injectAsync seams.
                          An audit switch, not a CI gate — injectDefer is the
                          prescribed fix for a cycle, so this flags the remedy.
      --json              Emit machine-readable JSON instead of human output.
      --fail-on-warn      Exit non-zero on warnings too, not just errors.

Exits 1 when problems are found; run \`illuma help\` for the full exit-code contract.

Read docs/ARCHITECTURE.md for the analysis pipeline and docs/ILLUMA_INTERNALS.md
for why this is a best-effort lint, not a verifier.
`;

function parse(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      tsconfig: { type: "string" },
      entry: { type: "string", multiple: true },
      strict: { type: "boolean" },
      json: { type: "boolean" },
      "fail-on-warn": { type: "boolean" },
    },
  });
}

async function run(argv: string[]): Promise<number> {
  let values: ReturnType<typeof parse>["values"];
  try {
    values = parse(argv).values;
  } catch (error) {
    process.stderr.write(`illuma lint: ${(error as Error).message}\n${HELP}\n`);
    return 2;
  }

  if (values.help) {
    await write(`${HELP}\n`);
    return 0;
  }

  if (values.entry?.length) {
    process.stderr.write(
      "illuma lint: --entry is not implemented yet; analyzing the whole tsconfig program.\n",
    );
  }

  try {
    const result = await analyze({
      tsconfig: values.tsconfig ?? "./tsconfig.json",
      strict: values.strict === true,
    });

    await write(`${values.json ? renderJson(result) : renderHuman(result)}\n`);

    const failing =
      result.cycles.length > 0 ||
      result.diagnostics.some((d) => d.severity === "error") ||
      (values["fail-on-warn"] === true &&
        result.diagnostics.some((d) => d.severity === "warning"));
    return failing ? 1 : 0;
  } catch (error) {
    if (error instanceof NotImplementedError) {
      process.stderr.write(`${error.message}\n`);
      return 2;
    }
    process.stderr.write(`illuma lint: ${(error as Error).message}\n`);
    return 2;
  }
}

export const lintCommand: Command = {
  name: "lint",
  summary: "Analyze a project's DI graph for cycles and unresolvable dependencies.",
  help: HELP,
  run,
};
