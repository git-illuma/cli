# @illuma/cli — Agent Guidelines

> Read this file first, then the doc for your task. The hard parts here are not in the code — they are in the *semantics of what we analyze*. Getting those wrong produces a tool that is confidently wrong, which is worse than no tool.

## Mission

The **`illuma` command-line tool** for Illuma projects. npm + JSR as `@illuma/cli`, Bun-based, mirroring `@illuma/core`'s toolchain. Commands live one per file in `src/commands/`, registered in `dispatch.ts` — the top-level help is generated from that table, so a command cannot ship undocumented.

Its first command, **`illuma lint`**, reconstructs the DI graph from TypeScript **source** without running the app, and answers two **co-equal** questions before runtime:

1. **Does the graph have a cycle?** → `[i401]`
2. **Will every dependency resolve?** → `[i400]` — is there a provider *on the resolution path*, or will the container walk to the root and throw?

Both crash at `bootstrap()`, both are cheap to catch statically, neither has any earlier warning today. Not "cycles, plus some extra checks".

## The ONE thing you must internalize

**Illuma does not declare its dependency edges — it discovers them by *executing* code.**

At `provide()` time it runs each factory/constructor in a dry-run probe (`InjectionContext.scanInto`); every `nodeInject(X)` that fires during that execution becomes an edge, with a `SHAPE_SHIFTER` proxy keeping the dry run alive. (Mechanism: [docs/ILLUMA_INTERNALS.md](docs/ILLUMA_INTERNALS.md).)

1. **We can never perfectly reproduce the runtime graph.** Branches, loops, computed tokens, dynamic imports, custom scanners all make the true edge set runtime-dependent. This is a **best-effort lint, not a verifier** — say so in output.
2. **Over-approximate, then label confidence.** Record the edge with `scanned-static`/`dynamic-unknown` and surface it; never silently drop or silently invent.
3. **The common case is still very catchable.** Decorated classes with literal `nodeInject(X)` — exactly what agents get wrong — are recoverable with low false positives.

## Golden rules

The recurring ways to get this wrong. Each maps to a section in [ILLUMA_INTERNALS](docs/ILLUMA_INTERNALS.md#defeaters).

1. **Token identity is by object reference, NEVER by name.** Two `new NodeToken("CONFIG")` are different nodes; one token under different import aliases is one node. Resolve identifiers to their declaration site through the type checker — that is why we depend on `ts-morph`, not regex. Keying by display name is the #1 correctness bug.
   **The one exception — `{ global: true }`.** That constructor consults a `globalThis` registry and, on a name hit of the same class, **returns the existing instance** ([`api/token.ts`](../core/src/lib/api/token.ts) ~line 49), so two declarations are **one** node and declaration-site keying splits them — the exact inverse of the usual failure. The registry is keyed by **name alone**; a same-name declaration under a different class throws `globalTokenConflict` (⇒ `i600`). Getting this wrong produces a **false `i400`**.
2. **`injectDefer` and `injectAsync*` are cycle-*breaking* seams.** The runtime never sees those edges. By default they must NOT close a cycle; under `--strict` they may. `injectDefer` is the *prescribed fix* for a cycle — flagging it by default means flagging the remedy.
3. **Singletons auto-materialize without `provide()`** — but the exemption is narrower than it looks. It requires a factory (a bare `{ singleton: true }` token with none still throws at instantiation) and it is disabled by `skipSelf`. Classes always get a synthesized factory, so `@Service` is exempt; plain `@NodeInjectable()`/`@Scoped()` is not a singleton and is **not** exempt.
4. **Multi-token members ("transparent" nodes) are exempt from runtime cycle detection.** Mirror `isNotTransparentProto` unless `--strict`.
5. **`optional` deps still form an edge** if the provider exists — they only change "throw vs null" on absence.
6. **`self`/`skipSelf` change *which container* resolves the edge**, they don't remove it.
7. **The provider set is dynamic — *prove* unresolvability, don't assume it.** `provide()` can be conditional, looped, spread, split across files and containers. "No provider" is a claim needing proof: absent from every container on the resolution path, and nothing in the project able to register it behind our back. **Proof holds ⇒ `i400` error, on par with `i401`. Proof blocked ⇒ warning naming the blocking construct.** Never silently drop a finding, never silently upgrade one.
8. **`Injector.get()/.produce()/.spawnChild()` and non-trivial async imports are opaque.** Detect the *boundary*, list it, don't guess the target.
9. **No constructor injection.** No reflection, no `reflect-metadata`. Never read ctor parameter *types* as edges — edges come only from `nodeInject*` call sites.
10. **Mirror the runtime's output contract.** Codes, `toString()` shapes (`NodeToken[NAME]`, `_ClassName`), and the `A -> B -> C` path format. Advice goes in `Diagnostic.hint`, never in `message`.

## Where we are

Phases 0–2a are done; **Phase 2b (resolvability) is next**. Scope, acceptance criteria and the failure-mode census live in [docs/ROADMAP.md](docs/ROADMAP.md) — don't duplicate them here.

## How to work here

- **Bun.** `bun install`, `bun run build|test|format:check|typecheck`. `bun run cli -- lint --tsconfig <path>` runs the CLI from source.
- **Runtime baseline: `@illuma/core@>=2.4.0`** (optional peer dep). When you claim the runtime does something, **run it against the installed core** rather than reading `../core/src` — the sibling repo is ahead of what users install, and a diagnostic modelling unreleased behaviour is worse than none. Every fixture that builds a container should agree with the real runtime.
- **Fixtures pin behaviour.** Every form and defeater gets a tiny project under `test/fixtures/` plus an assertion. That directory is excluded from the build tsconfig — it contains intentionally broken DI.
- **Keep dependencies minimal.** `ts-morph` is the only heavy dep allowed; otherwise Node built-ins. Match core's zero-bloat ethos.
- **Style:** Use `bun run format` before committing. Bun formats the source with a 90-column width and two-space indentation.
- **Comments record gotchas only** — a measured runtime fact, a trap, a "why not the obvious thing". Never narrate what the code already says.

## Definition of done

1. A fixture reproduces the input.
2. Tests assert the exact diagnostics (codes, node paths), for both default and `--strict` runs where they differ.
3. `bun run format:check && bun run typecheck && bun run test && bun run build` all pass.
4. If it changes what we can or cannot see, the opaque-boundary output and the relevant doc section are updated.
