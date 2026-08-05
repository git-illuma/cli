# Roadmap

Each phase is independently shippable and ends with acceptance criteria. Don't start one before the previous phase's tests are green. See [ARCHITECTURE.md](ARCHITECTURE.md) for module layout, [ILLUMA_INTERNALS.md](ILLUMA_INTERNALS.md) for the semantics.

## Northstar

**Predict container failures before the app runs.** Cycles are one failure mode out of many; the measure of this tool is the fraction of ways an Illuma container can crash that we can tell you about from source alone.

**Runtime baseline: `@illuma/core@>=2.4.0`** (optional peer dependency). 2.3.x has no `{ global: true }` registry and no `i600`. When you claim the runtime does something, **run it against the installed core** — the sibling `../core/src` is ahead of what ships, and a diagnostic modelling unreleased behaviour is worse than no diagnostic.

So the roadmap is organized against a census of every `InjectionError` the runtime can throw. Keep it honest: move rows as phases land, and add any failure mode you discover before deciding it's out of scope.

| Failure | Fires at | Predictable? | Phase |
| :-- | :-- | :-- | :-- |
| `circularDependency` (`i401`) | bootstrap; instantiation | high | **1 ✅** |
| `loopAlias` (`i201`) | `provide()` | high | **2 ✅** |
| `conflictingStrategies` (`i202`) | `nodeInject()` / `get()` | high | **1 ✅** |
| `globalTokenConflict` (`i600`) | **module eval — before any container exists** | high | **2a ✅** |
| `invalidCtor` (`i102`) | `provide`/`nodeInject` on an undecorated class | high | **2a ✅** |
| `invalidAlias` (`i200`) / `invalidProvider` (`i103`) | `provide()` on a malformed literal | high (literals) | **2a ✅** |
| `duplicate` / `duplicateFactory` (`i100`) | second provider for one token on a container | high (literals) | **2a ✅** |
| `notFound` (`i400`) | bootstrap; `get()`; instantiation | high | **2b** (warning today) |
| `outsideContext` | `nodeInject()` with no open context | high — purely syntactic | **2c** |
| `untracked` | instantiation-time inject the probe never saw | medium | **2c** |
| `bootstrapped` / `doubleBootstrap` / `parentNotBootstrapped` | out-of-order lifecycle calls | medium — needs ordering analysis | unscheduled |
| `destroyed` / `parentDestroyed` | use after destroy | low — lifetime-dependent | unscheduled |
| `instanceAccessFailed`, `accessFailed`, `unknownProtoNode`, `middlewareNextReused` | internal invariants | low | **not a goal** |

---

## Done

- **Phase 0 — scaffold.** Toolchain, `src/types/`, `graph/cycles.ts` + tests.
- **Phase 1 — MVP extraction.** Decorated classes and literal `nodeInject` via `ts-morph` with checker-backed identity. `i401`/`i202`; human + JSON output; exit codes. `src/load/`, `src/extract/`, `src/report/`, `src/analyze.ts`; `analyze.spec.ts`.
- **Phase 2 — provider & token model.** Tokens (default factory, `singleton`), `make*`, every provider shape, multi-token transparent members, `i201`, and a tokens-only `i400` warning. `src/extract/{tokens,build-index,resolve,scan,edges}.ts` + `graph/missing.ts`; `phase2.spec.ts`.
- **Phase 2a — well-formedness & identity.** Global-token merging by registry name (`extract/tokens.ts`) plus `i600`/`i102`/`i103`/`i200`/`i100` (`extract/wellformed.ts`). All local to a declaration site — no graph, no topology. `phase2a.spec.ts`.
- **Release hardening.** `no-coverage` (`extract/coverage.ts`): a run that indexes nothing says so instead of reporting "No problems found", and a tsconfig matching no files exits `2`. Subcommand dispatch (`src/commands/`).

**Known over-approximations still open:**

- `isIllumaExport` unwraps a single import-alias level. Deep re-export chains through a project's own barrel may not resolve — make the unwrapping recursive if this shows up.
- Class **expressions** (`const X = class {…}`) are not indexed, only `ClassDeclaration`s.
- Provider objects are only inspected as *arguments to a `provide()` call*. A provider bound to a variable first (`const p = { provide: T }; container.provide(p)`) is unchecked, so `i103`/`i200` can be missed there. Conservative by construction — a false negative, never a false positive.

---

## Phase 2b — Resolvability

Make "will this resolve?" a first-class answer, on par with cycle detection. Phase 2 shipped a timid version (`graph/missing.ts`): tokens only, single container, always a warning. That leaves the most common real failure uncaught — **a non-singleton injectable class that is injected but never provided crashes at `bootstrap()`**, and we say nothing.

Design: [ARCHITECTURE § Resolvability](ARCHITECTURE.md#resolvability). Semantics: [ILLUMA_INTERNALS § The resolution walk](ILLUMA_INTERNALS.md#the-resolution-walk--where-notfound-i400-comes-from).

**Requires Phase 2a's global-token merging** — without it, promoting `i400` to an error fails CI on correct code.

**Scope:**

- `index/containers.ts` — topology forest from `new NodeContainer({ parent })`, `.child()`, `spawnChild()`; attribute each `provide()` to a container; detect the flat-topology case. **The predicate must exclude `injectAsync*`**, which builds `new NodeContainer({ parent })` internally.
- `graph/resolvability.ts` — the walk per injection site, honouring `self` (cuts step 2) and `skipSelf` (cuts steps 1 *and* 3).
- **Extend to classes.** A `@NodeInjectable()`/`@Scoped()` node with no provider on the path is unresolvable; only `@Service`/`{ singleton: true }` is exempt.
- **Taint tracking** — computed/spread/conditional `provide()`, unmodelled child containers, `Injector.get/produce`, global scanners. Per-token where attributable, global where not.
- **Severity** — provable ⇒ `i400` **error**; tainted ⇒ warning naming the blocking construct.
- **`unimplemented-token`** (tool-specific, warning) — declared, no provider anywhere, no injection site. Deliberately not an error: a token stubbed ahead of its implementation is legitimate.

**Acceptance:**

- `unresolvable-class`: `@NodeInjectable()` injected, never provided ⇒ one `i400` **error**; the same class as `@Service` ⇒ nothing.
- `child-container-scope`: token on a child only, injected from the parent ⇒ `i400`; from the child ⇒ clean; from a grandchild through a grandparent ⇒ clean.
- `skipself-singleton`: `{ singleton: true }` injected with `skipSelf` from the root ⇒ `i400`.
- `dynamic-provide-taint`: a spread `provide(...list)` ⇒ every otherwise-provable `i400` degrades to a warning naming that site; exit returns to `0`.
- `declared-unimplemented`: declared, never provided, never injected ⇒ one `unimplemented-token`, exit `0`; exit `1` under `--fail-on-warn`.
- No regressions in `missing-provider`, `singleton-no-factory`, `optional-edge`, `multi-token`.

**Out of scope:** type-level checks (does `withClass(X)` satisfy `NodeToken<T>`?) — the compiler's job.

---

## Phase 2c — Call-site validity

One question, three payoffs: **is this `nodeInject` evaluated while the injection context is open?**

`InjectionContext.instantiate` ([`context/context.ts`](../../core/src/lib/context/context.ts) ~line 175) opens the context, calls `factory()` **synchronously**, and closes it in a `finally`. So the context is open for exactly the synchronous extent of construction. Anything else is a runtime error, not an analysis inaccuracy.

**Scope:**

- `extract/reachability.ts` — classify every call site as `evaluated-at-construction` / `deferred-or-never` / `unknown`. (`scan.ts`'s `evaluatedInScope` already *drops* deferred calls; this phase *reports* them.)
- **`outsideContext`** — a `nodeInject` that cannot run with the context open: a plain method body, a stored callback, or **after an `await` in an async factory** (`factory()` returns its promise, the `finally` closes the context, the continuation runs with it shut).
- **`untracked`** — the dual: context open, but the token was never in the probe's scanned set. Pinned upstream by `provider/tree-node.spec.ts`.
- **Conditional-inject rule.** The probe records only the branch it took, so a `nodeInject` under a condition that can differ between probe and instantiation is a latent `untracked` crash. Note `SHAPE_SHIFTER`: an injected value is a truthy proxy during the probe, so `if (cfg.enabled)` is *taken* while scanning and may not be later — the divergence runs both ways.

> **Validate first.** The `outsideContext` conclusions are derived from reading `context.ts`; unlike `untracked`, **no test in core pins them**. Task one is a fixture that runs the real runtime and confirms each case before we ship a diagnostic asserting it.

**Acceptance:** `closure-inject` reports the site as `outsideContext`-risky (it already asserts no `i401`); `method-inject` and `async-factory-inject` ⇒ `outsideContext`, clean before the first `await`; `conditional-inject` ⇒ `untracked` naming both branches; every existing cycle fixture keeps its verdict.

---

## Phase 3 — Defer/async edges, opaque boundaries

- `defer` edges from `injectDefer`; `async` edges from `injectAsync*` (follow only trivial `() => import('x').then(m => m.Y)`; else `dynamic-unknown`). **Until this lands, `--strict` only adds transparent-only cycles** — no defer/async edge is ever produced.
- `graph/boundaries.ts` — the opaque-boundary report: `nodeInject(Injector)` + `.get`/`.produce`/`.spawnChild`, non-trivial async targets, conditional/computed/spread `provide()`, `extendContextScanner`/`registerGlobalMiddleware`. State plainly what was not analyzed.
- Hierarchical containers: model `child()`/parent and `self`/`skipSelf` traversal as far as is sound; flag the rest.

**Acceptance:** a `defer`-broken cycle is silent by default and reported under `--strict`; `Injector.get()` appears in the boundary report; an async import is followed when trivial, flagged when not.

---

## Phase 4 — Hybrid corroboration (optional)

`hybrid/`: bootstrap the user's container in a child process, read ground-truth `proto.injections`, run the cycle pass on it. Executes user code — strictly opt-in (`--runtime`). Labeled "single-config ground truth"; validates the static graph, never replaces it.

**Possible upstream win:** a public `container.validate()` / graph-dump in `@illuma/core` that collects **all** cycles (the resolver throws on the first) and exposes the proto graph. Discuss via a core issue before relying on it.

---

## Fixture matrix

One directory per row under `test/fixtures/`.

| Fixture | Exercises | Phase |
| :-- | :-- | :-- |
| `class-cycle-2`, `class-cycle-3` | class `nodeInject` cycles | 1 |
| `class-acyclic` | no false positives | 1 |
| `token-identity` | same-name distinct tokens; aliased import = one node | 1 |
| `conflicting-strategies` | `i202` | 1 |
| `optional-edge` | `optional` still forms an edge | 2 |
| `alias-loop` | `i201` | 2 |
| `providers`, `provider-shapes` | every provider shape and spelling | 2 |
| `multi-token` | transparent members; exemption | 2 |
| `make-injectable` | `make*` helpers | 2 |
| `missing-provider` | `i400`; singleton and declared tokens NOT flagged | 2 |
| `singleton-no-factory` | bare `{ singleton: true }` ⇒ `i400` | 2 |
| `global-token-identity` | two `{ global: true }` declarations = ONE node | 2a |
| `global-token-conflict` | same global name, different token class ⇒ `i600` | 2a |
| `undecorated-class` | `i102`; `i200` in alias position | 2a |
| `invalid-provider` | `i103` on a provider object with no impl key | 2a |
| `duplicate-provider`, `bare-duplicate` | second factory throws; declare-then-implement does NOT | 2a |
| `conditional-provide` | mutually exclusive branches are not a duplicate | 2a |
| `nested-declarations` | tokens/classes below the top level | 2a |
| `ctor-param-inject` | a ctor parameter default is an edge | 2a |
| `closure-inject` | un-invoked closure is NOT an edge | 2a |
| `no-illuma`, `no-nodes` | `no-coverage`, not "no problems found" | 2a |
| `empty-program` | tsconfig matching no files ⇒ exit `2` | 2a |
| `unresolvable-class` | non-singleton class injected, never provided ⇒ `i400` error | 2b |
| `child-container-scope` | provider on the wrong container; ancestor walk | 2b |
| `skipself-singleton` | `skipSelf` disables auto-materialization | 2b |
| `dynamic-provide-taint` | spread `provide` degrades errors to warnings | 2b |
| `declared-unimplemented` | `unimplemented-token`; exit `0` without `--fail-on-warn` | 2b |
| `method-inject`, `async-factory-inject` | `outsideContext` | 2c |
| `conditional-inject` | `untracked` risk on branch divergence | 2c |
| `defer-break` | cycle broken by `injectDefer` (default vs `--strict`) | 3 |
| `async-import` | trivial vs non-trivial async target | 3 |
| `injector-imperative` | `Injector.get/produce` ⇒ opaque boundary | 3 |

Mine `../core/AGENTS.md`, `../core/docs/` and `../core/src/lib/container/tests/` for idiomatic snippets and edge cases the runtime already exercises.

## Non-goals

Auto-fixing cycles (we may *suggest* `injectDefer`, not rewrite code) · analyzing non-Illuma DI · visualizations (`--json` enables external tooling instead).
