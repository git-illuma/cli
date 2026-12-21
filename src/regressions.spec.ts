import { describe, expect, it } from "bun:test";
import { analyze } from "./analyze";
import { hasEdge, id, tsconfigOf, withCode } from "./test-helpers";

/**
 * Regressions from the adversarial review. Every case here was a *false
 * positive* the tool reported on code Illuma accepts, or a real failure it
 * stayed silent about — the two ways this analyzer can lose a user's trust.
 */

describe("regression — provider object shapes", () => {
  it("accepts shorthand, method, spread and implement() providers", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("provider-shapes") });

    // Core reads these objects with `in`, so all spellings are equivalent to it.
    expect(withCode(r.diagnostics, "i103")).toHaveLength(0);
    expect(withCode(r.diagnostics, "i400")).toHaveLength(0);
  });

  it("scans factories reached by shorthand, method and reference for edges", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("provider-shapes") });
    const DEP = id("provider-shapes", "main.ts", "DEP");

    expect(hasEdge(r, id("provider-shapes", "main.ts", "SHORTHAND"), DEP)).toBe(true);
    expect(hasEdge(r, id("provider-shapes", "main.ts", "METHOD"), DEP)).toBe(true);
    expect(hasEdge(r, id("provider-shapes", "main.ts", "BY_REFERENCE"), DEP)).toBe(true);
  });
});

describe("regression — evaluation reachability", () => {
  it("does not treat an un-invoked closure as a construction-time edge", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("closure-inject") });

    // The probe stores `() => nodeInject(B)` without calling it, so no cycle.
    expect(r.cycles).toHaveLength(0);
    const A = id("closure-inject", "main.ts", "A");
    const B = id("closure-inject", "main.ts", "B");
    expect(hasEdge(r, A, B)).toBe(false);
    expect(hasEdge(r, B, A)).toBe(true);
  });

  it("records a constructor parameter default as an edge", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("ctor-param-inject") });

    const Consumer = id("ctor-param-inject", "main.ts", "Consumer");
    const DEP = id("ctor-param-inject", "main.ts", "DEP");
    expect(hasEdge(r, Consumer, DEP)).toBe(true);
  });
});

describe("regression — duplicate providers", () => {
  it("does not flag mutually exclusive branches as a duplicate", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("conditional-provide") });
    expect(withCode(r.diagnostics, "i100")).toHaveLength(0);
  });

  it("flags a repeated bare declaration, not a declare-then-implement split", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("bare-duplicate") });
    const i100 = withCode(r.diagnostics, "i100");

    expect(i100).toHaveLength(1);
    expect(i100[0]?.nodes).toContain(id("bare-duplicate", "main.ts", "TWICE"));
  });
});

describe("regression — declarations below the top level", () => {
  it("indexes namespaced tokens and classes instead of reporting them", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("nested-declarations") });

    expect(r.graph.nodes.has(id("nested-declarations", "main.ts", "Inner"))).toBe(true);
    expect(r.graph.nodes.has(id("nested-declarations", "main.ts", "SETTING"))).toBe(true);
    expect(
      hasEdge(
        r,
        id("nested-declarations", "main.ts", "Inner"),
        id("nested-declarations", "main.ts", "SETTING"),
      ),
    ).toBe(true);
    expect(withCode(r.diagnostics, "i102")).toHaveLength(0);
  });
});

describe("regression — singleton suppression", () => {
  it("flags a singleton token with no factory, but not one with a factory", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("singleton-no-factory") });
    const i400 = withCode(r.diagnostics, "i400");

    expect(i400).toHaveLength(1);
    expect(i400[0]?.nodes).toContain(id("singleton-no-factory", "main.ts", "BARE"));
  });

  it("keeps the i400 message byte-identical to the runtime's", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("singleton-no-factory") });
    const i400 = withCode(r.diagnostics, "i400")[0];

    // Advice belongs in `hint`; `message` mirrors InjectionError.notFound.
    expect(i400?.message).toBe('No provider found for "NodeToken[BARE]".');
    expect(i400?.hint).toBeTruthy();
  });

  it("does not advise adding a default factory to a token that has one", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("missing-provider") });
    const byNode = (name: string) =>
      withCode(r.diagnostics, "i400").find((d) =>
        d.nodes?.includes(id("missing-provider", "tokens.ts", name)),
      );

    // WITH_DEFAULT was flagged *because* a factory alone does not resolve, so
    // the old blanket "give the token a default factory" described a fix that
    // does not work. ORPHAN has none, and there the advice still applies.
    expect(byNode("WITH_DEFAULT")?.hint).toContain("not enough on its own");
    expect(byNode("ORPHAN")?.hint).toContain("give the token a default factory");
  });
});

describe("regression — analysis coverage", () => {
  it("reports a run that found no Illuma at all instead of a clean bill", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("no-illuma") });
    const coverage = withCode(r.diagnostics, "no-coverage");

    expect(r.graph.nodes.size).toBe(0);
    expect(coverage).toHaveLength(1);
    expect(coverage[0]?.message).toContain('no "@illuma/core" import');
  });

  it("distinguishes an Illuma project whose declarations we did not recognize", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("no-nodes") });
    const coverage = withCode(r.diagnostics, "no-coverage");

    expect(coverage).toHaveLength(1);
    expect(coverage[0]?.message).toContain("no injectable class or token was recognized");
  });

  it("stays silent once anything was indexed", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("class-acyclic") });
    expect(withCode(r.diagnostics, "no-coverage")).toHaveLength(0);
  });

  it("fails outright when the tsconfig matches no source files", async () => {
    await expect(analyze({ tsconfig: tsconfigOf("empty-program") })).rejects.toThrow(
      /matched no source files/,
    );
  });
});
