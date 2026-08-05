# Contributing to @illuma/cli

> Before writing any code, read **[AGENTS.md](AGENTS.md)** and the design docs under **[docs/](docs/)**. This tool reasons about a DI graph that Illuma builds *by executing code at runtime* — the non-obvious constraints are documented there, not in the source.

## Setup

Install **[Bun](https://bun.sh/)** at the version in `package.json`'s `packageManager`, then `bun install`.

## Workflow

```bash
bun run lint        # Biome: check for issues
bun run lint:fix    # Biome: auto-fix
bun run typecheck   # tsc --noEmit
bun run test        # Vitest
bun run build       # tsup -> dist/ (library + `illuma` binary)
bun run cli -- lint --tsconfig <path>   # run the CLI from source during development
```

## CI/CD Checks

On every Pull Request, GitHub Actions runs:
- Linting & formatting (`lint`)
- Type validity (`typecheck`)
- JSR slow-types check (`jsr publish --dry-run`)
- Build + unit tests (`test`)

## What to contribute

- **Fixtures first.** Every analyzer behaviour must be pinned by a fixture under `test/fixtures/` (a small Illuma project) plus an assertion on the diagnostics it produces. New dependency form or defeater → new fixture.
- **Honesty over completeness.** This is a *lint, not a verifier*. When you cannot resolve something statically, emit a `dynamic-unknown` edge or an `opaque-boundary` diagnostic — never guess silently. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Match the runtime.** Output (error codes, token names, cycle paths) must mirror `@illuma/core`'s `InjectionError`. See [docs/ILLUMA_INTERNALS.md](docs/ILLUMA_INTERNALS.md#contracts-to-reuse).

## What to avoid

- **Heavy dependencies.** `ts-morph` is the one allowed heavy dependency (it wraps the TypeScript compiler API). Everything else should be Node built-ins. Discuss before adding a dependency.
- **Name-based token identity.** Illuma identifies tokens by object reference, not by string name. Always resolve to the declaration site via the type checker. This is the single most common way to get the analysis wrong — see [docs/ILLUMA_INTERNALS.md](docs/ILLUMA_INTERNALS.md).
- **Breaking changes without discussion.**
