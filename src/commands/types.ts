export interface Command {
  readonly name: string;
  /** One line, listed under COMMANDS in the top-level help. */
  readonly summary: string;
  readonly help: string;
  /**
   * Takes the arguments *after* the command name and returns the exit code.
   * Commands parse their own options, so an unknown flag is rejected against the
   * command that would have had to honour it.
   */
  run(argv: string[]): Promise<number>;
}
