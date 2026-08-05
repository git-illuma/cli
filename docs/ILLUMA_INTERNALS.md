# Illuma Internals — what the analyzer is up against

How `@illuma/core` builds and resolves its dependency graph, for someone writing a static analyzer over it. File references point into `../../core/src`. Read this before writing extraction logic.

> Illuma's edges are a **side effect of executing code**, not a declaration you can read. Everything below marks where our approximation is exact, where it over-counts, and where it is blind.

---

## 1. How an edge comes to exist

Illuma has **no constructor injection and no reflection/metadata**. A dependency is only ever a call to `nodeInject(token)` inside a function body Illuma executes.

### The probe (`scanInto`)

`provide()` builds a `ProtoNode`, whose constructor immediately **dry-runs the factory** to learn its dependencies:

- [`provider/proto.ts`](../../core/src/lib/provider/proto.ts) — `new ProtoNodeSingle(token, factory)` calls `InjectionContext.scanInto(factory, this.injections)`.
- [`context/context.ts`](../../core/src/lib/context/context.ts) `scanInto`:
  1. `open()` a context with **`injector = null`**,
  2. `try { factory() } catch {}` — runs the factory, swallowing all errors,
  3. runs any registered context scanners,
  4. flushes the collected `nodeInject` calls into the proto's `injections` set.
- [`api/injection.ts`](../../core/src/lib/api/injection.ts) `nodeInject`: records the edge via `InjectionContext.addDep({ token, optional, self, skipSelf })`, then — because `injector` is null during the probe — returns the **`SHAPE_SHIFTER`** proxy ([`api/proxy.ts`](../../core/src/lib/api/proxy.ts)) so the factory body can keep running past the inject call.

For a class, `@NodeInjectable()` synthesizes the factory `() => new ctor()` ([`api/decorator.ts`](../../core/src/lib/api/decorator.ts)), so the probe **constructs the class**, which runs its field initializers (`x = nodeInject(Y)`) and constructor — that's how class edges are discovered.

**Why it matters:** the edges *are* the `nodeInject(X)` call sites in field initializers, ctor bodies and factory closures — syntactically present, so recoverable. But the *exact set* is whatever the probe's single execution reached.

### The lifecycle

```
provide(p)         -> build ProtoNode, scanInto() probes deps              [edges discovered here]
provide(...)       -> may be called many times, conditionally, per container
bootstrap()        -> _buildInjectionTree() -> resolveTreeNode() per proto  [CYCLE DETECTION here -> throws i401]
get(token)         -> instantiates lazily (or eagerly if { instant: true })
```

- [`container/container.ts`](../../core/src/lib/container/container.ts) — `provide()` accepts a single provider, an array, a token declaration, or a constructor; `bootstrap()` calls `_buildInjectionTree()`.
- [`provider/resolver.ts`](../../core/src/lib/provider/resolver.ts) — `resolveTreeNode()` is an **iterative white/gray/black DFS**. On revisiting a node already on the active path it calls `throwCircularDependencyCycle()`, which slices the stack from the first occurrence and throws `InjectionError.circularDependency(token, cyclePath)`. **This is the algorithm we mirror in [`src/graph/cycles.ts`](../../cli/src/graph/cycles.ts).**

`instant: false` (the default) only defers *value construction* to first `get()`. The graph is still built and cycles still throw at `bootstrap()`. So `instant` does **not** break cycles — don't confuse it with `injectDefer`.

### The resolution walk — where `notFound` (`i400`) comes from

The algorithm the **resolvability** pass mirrors, as `findProto` implements it ([`provider/resolver.ts`](../../core/src/lib/provider/resolver.ts) ~lines 35–65). For a dependency on `token` with `{ optional, self, skipSelf }`:

1. **Own container** — unless `skipSelf`, look the token up in this container's `singleNodes`/`multiNodes`. Hit ⇒ resolved.
2. **Ancestors** — unless `self`, walk `upstreamGetter` up the parent chain. The walk covers the **whole ancestor chain**, not just the immediate parent ([`container/container.ts`](../../core/src/lib/container/container.ts) ~line 504). Hit ⇒ resolved.
3. **Singleton auto-materialization** — unless `skipSelf`, if the token is a `NodeToken` with `opts.singleton`, Illuma materializes a proto **on the spot** from `token.opts.factory`. No `provide()` needed.
4. **Otherwise** — `MultiNodeToken` returns `null`/`[]` (never throws); `optional` returns `null`; anything else **throws `InjectionError.notFound`**. For an injectable class the thrown token is the synthetic `_<Ctor>` one (via `getInjectableToken`).

**A default factory alone does not make a token resolvable** — measured against `@illuma/core@2.4.0`, not inferred:

| Token | `provide()` | Result |
| :-- | :-- | :-- |
| `{ factory }` | none | **throws `i400`** — step 3 is gated on `singleton`, so no proto is ever built |
| `{ factory, singleton: true }` | none | resolves — step 3 materializes a proto from `opts.factory` |
| `{ factory }` | `provide(TOKEN)` | resolves — the bare declaration builds a proto that falls back on `opts.factory` |
| `{ singleton: true }`, no factory | none | throws at instantiation (`tree-node.ts`) |

So the resolvable-without-an-implementation rule is `hasDefaultFactory && (declared || singleton)`, never `hasDefaultFactory` on its own. Treating the factory as sufficient is a false negative that hides a real bootstrap crash.

Three consequences that define what we can prove:

- **Failure is usually at `bootstrap()`, not at first `get()`.** Steps 1–4 run inside `_buildInjectionTree()` for every dependency of everything provided, so a missing provider crashes at startup exactly like a cycle (`errors.spec.ts:146`, `container.spec.ts:525`). The first-`get()` path (`container.ts` ~line 369) applies only to a token nobody provided and someone asked for imperatively. Hence: same severity as `i401`.
- **`skipSelf` disables step 3 as well as step 1.** A `{ singleton: true }` token injected with `skipSelf` does NOT auto-materialize — an ancestor must have it, or it throws.
- **A singleton without a factory is not safe.** Step 3 builds `new ProtoNodeSingle(token, undefined)`; the failure is deferred to instantiation, where [`tree-node.ts`](../../core/src/lib/provider/tree-node.ts) (~line 288) throws `notFound` because `proto.factory ?? token.opts?.factory` is empty. Pinned by `container/tests/audit-fixes.spec.ts`. **`singleton` alone must not suppress our diagnostic — only `singleton` *with* a factory.**

By contrast **every injectable class has a factory**: the decorators synthesize `new NodeToken('_'+ctor.name, { factory: () => new ctor(), singleton: opts?.singleton })` ([`api/decorator.ts`](../../core/src/lib/api/decorator.ts)). So `@Service` is genuinely safe without `provide()`, while plain `@NodeInjectable()`/`@Scoped()` is **not** — no `singleton` flag, step 3 skipped, injecting without providing throws at bootstrap.

---

## 2. Dependency-expression forms

| Form | Example | Recoverable? |
| :-- | :-- | :-- |
| `nodeInject` in `@NodeInjectable`/`@Service`/`@Scoped` class field/ctor | `@Service() class A { b = nodeInject(B) }` | **Easy** (the agent-cycle case) |
| `nodeInject` in a factory closure | `T.withFactory(() => new T(nodeInject(Dep)))` | **Easy** if arg is a lexical identifier |
| `nodeInject(SomeClass)` (class as token) | `nodeInject(ConfigService)` | **Medium** — needs the ctor→token map |
| `nodeInject(TOKEN, { optional/self/skipSelf })` | `nodeInject(CFG, { optional: true })` | **Easy** to read modifiers from inline literal |
| Alias provider | `{ provide: A, alias: B }` / `A.withAlias(B)` | **Easy** — `A → B` edge |
| Value provider | `CFG.withValue({...})` | **Easy** — guaranteed leaf, no edges |
| Multi-token membership | repeated `PLUGIN.withClass(X)` | **Medium** — union of co-located literal sites |
| `injectDefer(X)` | cycle workaround | **Medium** — edge exists but is cycle-breaking |
| `injectAsync*` with trivial `import()` | `injectAsync(() => import('./x').then(m => m.Y))` | **Hard** — only trivial single-import bodies |
| `nodeInject` on a conditional branch | `if (flag) nodeInject(X)` | **Hard** — over-counts vs runtime |
| Computed/forwarded token | `nodeInject(pickToken())`, `nodeInject(cond ? A : B)` | **Impossible** — mark `dynamic-unknown` |
| Edge added by a custom context scanner | `Illuma.extendContextScanner(...)` | **Impossible** statically |

---

## 3. Defeaters

Patterns that break or mislead a static analyzer, with the mitigation we adopt. Keep in sync with reality.

### Fatal (the tool's ceiling — cannot be fixed, only honestly bounded)

- **Edges are execution side effects.** The authoritative set is whatever the probe ran. → Pattern-match all `nodeInject*` call sites; emit per-edge confidence; document that we approximate, never reproduce.
- **`SHAPE_SHIFTER` masks values.** During the probe an injected-but-unresolved value is a truthy proxy, so `if (cfg.enabled) nodeInject(X)` takes the branch in the probe but maybe not at real instantiation. Even Illuma's own edge set is path-dependent. → Over-approximate (record all branches) and flag `may-not-fire`.

### Major (must be modeled or you get false positives/negatives)

- **`injectDefer` hides cycles by design** ([`utils/defer.ts`](../../core/src/lib/utils/defer.ts)). It injects only `Injector` + `LifecycleRef`; the real target is resolved lazily via `injector.get()` *after* bootstrap, so it never enters the proto graph. → Model as a distinct `defer` edge kind. **Excluded** from cycle detection by default, **included** under `--strict`.
- **Async sub-container hatches** `injectAsync` / `injectEntryAsync` / `injectGroupAsync` ([`utils/inheritance.ts`](../../core/src/lib/utils/inheritance.ts)) lazily create child containers and resolve a dynamic `import()`/flagged target. → `async` edge kind; follow only trivial single-import bodies; otherwise `dynamic-unknown` + opaque boundary.
- **ctor→token mapping is a runtime registry.** `@NodeInjectable`/`make*` register `ctor → NodeToken("_" + ctor.name)` in `Illuma._classRegistry` ([`api/decorator.ts`](../../core/src/lib/api/decorator.ts)); `extractToken` ([`api/token-utils.ts`](../../core/src/lib/api/token-utils.ts)) resolves a class dep through it. → Reconstruct the map statically from all decorator/`make*` sites; replicate `extractToken`'s class→token rule.
- **Token identity is by object reference.** Same-name tokens are distinct; aliased imports are one node. → Key nodes by declaration site via the checker; never by name. (See Golden Rule #1.)
- **`{ global: true }` inverts that rule.** `NodeBaseImpl`'s constructor ([`api/token.ts`](../../core/src/lib/api/token.ts) ~line 49) keeps a registry on `globalThis`; for a `global` token whose name is already registered **by the same class** it `return`s the existing instance, so `new` yields the *pre-existing* object. Two same-named global declarations are therefore **one** node — and a name collision across *different* classes (`NodeToken` vs `MultiNodeToken`) throws `globalTokenConflict` at module-eval time, before any container exists. → Merge nodes keyed `(name, class)` when `opts.global` is set; report the cross-class collision as a predictable startup failure. Declaration-site keying alone is **wrong** here and yields false `i400`s.
- **Cycle detection exempts transparent (multi-member) nodes** (`isNotTransparentProto`, [`provider/resolver.ts`](../../core/src/lib/provider/resolver.ts) / [`provider/proto.ts`](../../core/src/lib/provider/proto.ts)). There's also a second runtime-only layer (per-node `_inProgress` flags in [`provider/tree-node.ts`](../../core/src/lib/provider/tree-node.ts)) that throws only during real instantiation. → Mirror the transparent exemption by default; document that some sibling/multi cycles are runtime-only.
- **Imperative resolution via `Injector`** ([`utils/injector.ts`](../../core/src/lib/utils/injector.ts)): `nodeInject(Injector)` then `.get(token)` / `.produce(fn)` / `.spawnChild()`. `produce()` instantiates classes never registered anywhere. → Flag any class injecting `Injector` as an opaque boundary; best-effort track literal `.get(LiteralToken)` as low-confidence edges only.
- **Singleton auto-materialization.** `{ singleton: true }` tokens and `@Service` classes are provided at root on first resolution with no `provide()` ([`provider/resolver.ts`](../../core/src/lib/provider/resolver.ts) lines ~50). → Treat them as implicitly provided — but **only when a factory exists**, and **only when the injection site is not `skipSelf`**. A bare `{ singleton: true }` token with no factory still throws (see "The resolution walk"). Classes always carry a synthesized factory, so `@Service` is always safe; `@NodeInjectable()`/`@Scoped()` is not.
- **The provider set is non-static.** Conditional/looped/spread `provide()`, declaration-then-implementation split, child-container overrides, `self`/`skipSelf` scoping. → Collect literal sites. Do **not** conclude "no provider exists" from their absence alone: first establish that the *container topology is provable* (see [ARCHITECTURE.md](ARCHITECTURE.md#resolvability)) — no unmodelled child containers, no computed/spread `provide()` that could register the token. Provable ⇒ error; unprovable ⇒ warning naming the specific construct that blocked the proof. Never silently drop the finding, and never silently upgrade it.
- **Custom scanners & middlewares** ([`global/global.ts`](../../core/src/lib/global/global.ts), `Illuma.extendContextScanner` / `registerGlobalMiddleware`) add edges or swap instances at runtime, possibly from another package, on shared `globalThis` state. → Detect registration sites and warn the graph may be incomplete.

### Minor

- **Import aliasing / re-exports** of `nodeInject` and tokens (`import { nodeInject as inj }`). → Resolve the imported binding, not the literal identifier.
- **`instant: false` timing.** Doesn't change edge shape. It defers *instantiation*, not tree building: a dependency of anything provided is still resolved (and still throws `notFound`) at `bootstrap()`. Only the "nobody provided it, someone calls `get()`" case waits for first `get()`. → Report the diagnostic either way; don't assert *when* it would fire unless the site is imperative.

---

## 4. Contracts to reuse

Mirror these exactly, so CLI output matches what developers see at runtime.

### Error codes ([`errors.ts`](../../core/src/lib/errors.ts))

`InjectionError` messages are prefixed `[i<code>]`. The ones we emit:

| Our diagnostic | Code | Runtime message shape |
| :-- | :-- | :-- |
| Circular dependency | `i401` | `Circular dependency detected while resolving "X":\n A -> B -> C` |
| Provider not found | `i400` | `No provider found for "X".` |
| Declared but never implemented (tool-specific) | `unimplemented-token` | n/a — nothing fails at runtime *yet*; see [ROADMAP](ROADMAP.md) Phase 2b |
| Conflicting strategies (`self` + `skipSelf`) | `i202` | `Token "X" cannot use both 'self' and 'skipSelf' strategies.` |
| Loop alias (token aliases itself) | `i201` | `Token "X" cannot alias itself in a loop.` |
| Opaque boundary (tool-specific) | `opaque-boundary` | n/a — our own diagnostic |

Full code table is in `../core/AGENTS.md` (Error Reference) and `ERR_CODES` in [`errors.ts`](../../core/src/lib/errors.ts).

### Display names (`toString()`)

- `NodeToken` → `NodeToken[NAME]`, `MultiNodeToken` → `MultiNodeToken[NAME]` ([`api/token.ts`](../../core/src/lib/api/token.ts)).
- Injectable class → synthetic token named `_<CtorName>` ([`api/decorator.ts`](../../core/src/lib/api/decorator.ts)).
- `formatNodeName` ([`errors.ts`](../../core/src/lib/errors.ts)) falls back to the constructor `name` for classes. Cycle paths join names with ` -> `.

### Algorithms / data shapes to mirror

- **Cycle path** = slice the DFS path stack from the first reoccurrence of the repeated node (`throwCircularDependencyCycle`). Implemented in [`src/graph/cycles.ts`](../../cli/src/graph/cycles.ts).
- **Edge record** mirrors `iInjectionNode { token, optional, self, skipSelf }` ([`context/types.ts`](../../core/src/lib/context/types.ts)) → our `GraphEdge`.
- **Transparent exemption** = `isNotTransparentProto`.

> Do **not** import and call `resolveTreeNode` — it is `@internal`, coupled to live `ProtoNode` objects, a dedup cache and an `upstreamGetter`. Reuse the algorithm shape, not the entangled function. (Phase 4 runs the real `bootstrap()` instead.)

---

## 5. Key files in `@illuma/core`

| Concern | File |
| :-- | :-- |
| Edge recording (`nodeInject`) | [`api/injection.ts`](../../core/src/lib/api/injection.ts) |
| Dry-run probe (`scanInto`), context stack | [`context/context.ts`](../../core/src/lib/context/context.ts) |
| `SHAPE_SHIFTER` proxy | [`api/proxy.ts`](../../core/src/lib/api/proxy.ts) |
| Proto nodes (single/multi/transparent), `scanInto` callsites | [`provider/proto.ts`](../../core/src/lib/provider/proto.ts) |
| Provider shape extraction (value/factory/useClass/alias) | [`provider/extractor.ts`](../../core/src/lib/provider/extractor.ts) |
| Tree build + **cycle detection** | [`provider/resolver.ts`](../../core/src/lib/provider/resolver.ts) |
| Container: `provide` / `bootstrap` / `get` / `produce` / `child` | [`container/container.ts`](../../core/src/lib/container/container.ts) |
| Decorators + class registry + `extractToken` rule | [`api/decorator.ts`](../../core/src/lib/api/decorator.ts), [`api/token-utils.ts`](../../core/src/lib/api/token-utils.ts) |
| Tokens (`withClass`/`withValue`/`withFactory`/`withAlias`) | [`api/token.ts`](../../core/src/lib/api/token.ts) |
| `injectDefer` (cycle-break) | [`utils/defer.ts`](../../core/src/lib/utils/defer.ts) |
| Async sub-containers | [`utils/inheritance.ts`](../../core/src/lib/utils/inheritance.ts) |
| Imperative `Injector` | [`utils/injector.ts`](../../core/src/lib/utils/injector.ts) |
| Error contract | [`errors.ts`](../../core/src/lib/errors.ts) |
| Idiomatic usage (great fixture source) | `../core/AGENTS.md`, `../core/docs/` |
