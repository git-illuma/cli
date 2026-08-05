import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMMANDS, run } from "./commands/dispatch";
import { tsconfigOf } from "./test-helpers";

/**
 * The command surface is a contract with users' shells and CI configs, so it is
 * pinned here: which spellings reach help, and which exit code each path
 * returns. Streams are captured rather than written through, so a failing
 * assertion is not buried in a page of help text.
 */

const VERSION = "9.9.9-test";

let stdout: string;
let stderr: string;

beforeEach(() => {
  stdout = "";
  stderr = "";
  vi.spyOn(process.stdout, "write").mockImplementation((chunk, ...args) => {
    stdout += String(chunk);
    // `write(chunk, cb)` and `write(chunk, encoding, cb)` — the callback is
    // whichever trailing argument is a function, and io.ts awaits it.
    const callback = args.find((arg) => typeof arg === "function");
    if (callback) (callback as (error?: Error | null) => void)(null);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
});

afterEach(() => vi.restoreAllMocks());

describe("illuma — help", () => {
  it.each(["help", "--help", "-h"])("prints the top-level help for %s", async (flag) => {
    const code = await run([flag], VERSION);

    expect(code).toBe(0);
    expect(stdout).toContain("illuma <command> [options]");
    expect(stdout).toContain("lint");
    expect(stderr).toBe("");
  });

  it("lists every command it can dispatch to, with a summary", async () => {
    await run(["help"], VERSION);

    // The help is generated from the command table, so this catches a command
    // added without a summary — a blank column instead of a description.
    for (const command of COMMANDS) {
      const line = stdout
        .split("\n")
        .find((l) => l.trimStart().startsWith(`${command.name} `));
      expect(line, `${command.name} is missing from the help`).toBeDefined();

      const summary = line?.slice(line.indexOf(command.name) + command.name.length);
      expect(summary?.trim(), `${command.name} has no summary`).not.toBe("");
    }
  });

  it("routes `help lint` to the same text as `lint --help`", async () => {
    await run(["help", "lint"], VERSION);
    const viaTopic = stdout;

    stdout = "";
    const code = await run(["lint", "--help"], VERSION);

    expect(code).toBe(0);
    expect(stdout).toBe(viaTopic);
    expect(stdout).toContain("illuma lint [options]");
  });

  it("sends the help to stderr and fails when no command is given", async () => {
    const code = await run([], VERSION);

    // Exiting 0 having analyzed nothing is the failure mode `no-coverage`
    // exists to prevent; a bare invocation must not look like a clean run.
    expect(code).toBe(2);
    expect(stderr).toContain("illuma <command> [options]");
    expect(stdout).toBe("");
  });
});

describe("illuma — version", () => {
  it.each(["version", "--version", "-v"])("prints the version for %s", async (flag) => {
    const code = await run([flag], VERSION);

    expect(code).toBe(0);
    expect(stdout.trim()).toBe(VERSION);
  });
});

describe("illuma — dispatch", () => {
  it("rejects an unknown command with the list of real ones", async () => {
    const code = await run(["frobnicate"], VERSION);

    expect(code).toBe(2);
    expect(stderr).toContain('unknown command "frobnicate"');
    expect(stderr).toContain("lint");
    expect(stdout).toBe("");
  });

  it("rejects an unknown help topic the same way", async () => {
    const code = await run(["help", "frobnicate"], VERSION);

    expect(code).toBe(2);
    expect(stderr).toContain('unknown command "frobnicate"');
  });

  it("no longer analyzes without the lint command", async () => {
    // The analyzer used to be the whole binary; options alone must not run it.
    const code = await run(["--tsconfig", tsconfigOf("class-acyclic")], VERSION);

    expect(code).toBe(2);
    expect(stderr).toContain("unknown command");
  });
});

describe("illuma lint", () => {
  it("reports a clean project and exits 0", async () => {
    const code = await run(["lint", "--tsconfig", tsconfigOf("class-acyclic")], VERSION);

    expect(code).toBe(0);
    expect(stdout).toContain("No problems found");
  });

  it("exits 1 on a cycle", async () => {
    const code = await run(["lint", "--tsconfig", tsconfigOf("class-cycle-2")], VERSION);

    expect(code).toBe(1);
    expect(stdout).toContain("[i401]");
  });

  it("emits JSON for --json", async () => {
    const code = await run(
      ["lint", "--tsconfig", tsconfigOf("class-acyclic"), "--json"],
      VERSION,
    );

    expect(code).toBe(0);
    expect(() => JSON.parse(stdout)).not.toThrow();
  });

  it("exits 2 on an unparseable option", async () => {
    const code = await run(["lint", "--nonsense"], VERSION);

    expect(code).toBe(2);
    expect(stderr).toContain("illuma lint:");
  });

  it("accepts --strict as a boolean flag", async () => {
    const code = await run(
      ["lint", "--strict", "--tsconfig", tsconfigOf("class-acyclic")],
      VERSION,
    );

    expect(code).toBe(0);
    expect(stderr).toBe("");
  });

  it.each(["--mode", "--strict-exit"])("rejects %s, which was replaced", async (flag) => {
    const code = await run(["lint", flag], VERSION);

    expect(code).toBe(2);
    expect(stderr).toContain("illuma lint:");
  });

  it("passes a warning-only project by default", async () => {
    const code = await run(
      ["lint", "--tsconfig", tsconfigOf("missing-provider")],
      VERSION,
    );

    expect(code).toBe(0);
    expect(stdout).toContain("[i400] warning");
  });

  it("fails the same project under --fail-on-warn", async () => {
    const code = await run(
      ["lint", "--fail-on-warn", "--tsconfig", tsconfigOf("missing-provider")],
      VERSION,
    );

    expect(code).toBe(1);
  });

  it("exits 2 when the tsconfig does not exist", async () => {
    const code = await run(["lint", "--tsconfig", "./does-not-exist.json"], VERSION);

    expect(code).toBe(2);
    expect(stderr).toContain("illuma lint:");
  });
});
