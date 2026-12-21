# Contributing to @illuma/cli

> Before writing any code, read **[AGENTS.md](AGENTS.md)** and the design docs under **[docs/](docs/)**. This tool reasons about a DI graph that Illuma builds *by executing code at runtime* — the non-obvious constraints are documented there, not in the source.

## Local checks

Use [Bun](https://bun.sh/) 1.4.5, the version pinned in `package.json`. Run these
commands from the repository root.

```sh
bun install --frozen-lockfile
bun run format:check
bun run typecheck
bun run test
bun run build
```

Run `bun run format` to apply formatting. Both formatting commands use `bun fmt`
with the settings in `bunfig.toml`. TypeScript checks the source and tests separately
from formatting. There is no separate linter.

## Tests

Write tests next to the code in `*.spec.ts` files and import helpers such as
`describe`, `it`, `expect`, `mock` and `spyOn` from `bun:test`. The test script runs
`bun test --isolate` so each file gets a fresh global environment. To focus on one
file, run `bun test ./src/analyze.spec.ts`. Add `--watch` to rerun tests as you edit.

Use `bun run test:watch` for the full suite. To run the analyzer itself, use
`bun run cli -- lint --tsconfig <path>`. The `lint` subcommand checks an Illuma
dependency graph.

## CI checks

For source changes targeting `main`, CI checks formatting, types and JSR slow
types (`bunx jsr publish --dry-run`). It also builds the CLI and runs the Bun
tests on Linux.

## What to contribute

- **Fixtures first.** Every analyzer behaviour must be pinned by a fixture under `test/fixtures/` (a small Illuma project) plus an assertion on the diagnostics it produces. New dependency form or defeater → new fixture.
- **Honesty over completeness.** This is a *lint, not a verifier*. When you cannot resolve something statically, emit a `dynamic-unknown` edge or an `opaque-boundary` diagnostic — never guess silently. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Match the runtime.** Output (error codes, token names, cycle paths) must mirror `@illuma/core`'s `InjectionError`. See [docs/ILLUMA_INTERNALS.md](docs/ILLUMA_INTERNALS.md#contracts-to-reuse).

## What to avoid

- **Heavy dependencies.** `ts-morph` is the one allowed heavy dependency (it wraps the TypeScript compiler API). Everything else should be Node built-ins. Discuss before adding a dependency.
- **Name-based token identity.** Illuma identifies tokens by object reference, not by string name. Always resolve to the declaration site via the type checker. This is the single most common way to get the analysis wrong — see [docs/ILLUMA_INTERNALS.md](docs/ILLUMA_INTERNALS.md).
- **Breaking changes without discussion.**
