import { write } from "./io";
import { lintCommand } from "./lint";
import type { Command } from "./types";

export const COMMANDS: readonly Command[] = [lintCommand];

const HELP_FLAGS = ["help", "--help", "-h"];
const VERSION_FLAGS = ["version", "--version", "-v"];

/** Generated from COMMANDS so a new command cannot go missing from the help. */
export function helpText(): string {
  const width = Math.max(...COMMANDS.map((c) => c.name.length)) + 2;
  const lines = COMMANDS.map((c) => `  ${c.name.padEnd(width)}${c.summary}`);

  return `
illuma — tooling for Illuma dependency-injection projects

USAGE
  illuma <command> [options]

COMMANDS
${lines.join("\n")}

OPTIONS
  -h, --help      Show this help. After a command name, shows that command's help.
  -v, --version   Print version.

EXIT CODES
  0  Finished with nothing to report.
  1  The command found problems.
  2  Tool or usage error (bad args, unknown command, missing tsconfig).
`;
}

function commandNamed(name: string): Command | undefined {
  return COMMANDS.find((c) => c.name === name);
}

function unknownCommand(name: string): number {
  const names = COMMANDS.map((c) => c.name).join(", ");
  process.stderr.write(
    `illuma: unknown command "${name}". Available: ${names}.\nRun \`illuma help\` for usage.\n`,
  );
  return 2;
}

/** Takes the arguments after the binary name, so a test can drive it directly. */
export async function run(argv: string[], version: string): Promise<number> {
  const [first, ...rest] = argv;

  // A bare `illuma` is a usage error, not a successful run: exiting 0 having
  // analyzed nothing is the same lie the `no-coverage` diagnostic exists to
  // prevent. The help still goes out — to stderr, with a non-zero code.
  if (first === undefined) {
    process.stderr.write(`${helpText()}\n`);
    return 2;
  }

  if (HELP_FLAGS.includes(first)) {
    // `illuma help lint` prints exactly what `illuma lint --help` prints.
    const topic = rest[0];
    if (topic === undefined) {
      await write(`${helpText()}\n`);
      return 0;
    }
    const command = commandNamed(topic);
    if (!command) return unknownCommand(topic);
    await write(`${command.help}\n`);
    return 0;
  }

  if (VERSION_FLAGS.includes(first)) {
    await write(`${version}\n`);
    return 0;
  }

  const command = commandNamed(first);
  if (!command) return unknownCommand(first);

  return command.run(rest);
}
