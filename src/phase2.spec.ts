import { describe, expect, it } from "bun:test";
import { analyze } from "./analyze";
import { hasEdge, id, tsconfigOf } from "./test-helpers";

describe("analyze — Phase 2 provider shapes", () => {
  it("models value (leaf), factory, useClass, and alias providers", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("providers") });
    const CONFIG = id("providers", "tokens.ts", "CONFIG");
    const DB = id("providers", "tokens.ts", "DB");
    const SERVICE = id("providers", "tokens.ts", "SERVICE");
    const PRIMARY = id("providers", "tokens.ts", "PRIMARY_DB");

    // factory: DB resolves CONFIG.
    expect(hasEdge(r, DB, CONFIG, "sync")).toBe(true);
    // useClass: SERVICE constructs UserService, which injects DB.
    expect(hasEdge(r, SERVICE, DB, "sync")).toBe(true);
    // alias: PRIMARY_DB -> DB.
    expect(hasEdge(r, PRIMARY, DB, "alias")).toBe(true);
    // value: CONFIG is a leaf — no outgoing edges.
    expect(r.graph.edges.some((e) => e.from === CONFIG)).toBe(false);

    expect(r.cycles).toHaveLength(0);
    expect(r.diagnostics.filter((d) => d.code === "i400")).toHaveLength(0);
  });

  it("self-alias is flagged i201", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("alias-loop") });
    const i201 = r.diagnostics.filter((d) => d.code === "i201");
    expect(i201).toHaveLength(1);
    expect(i201[0]?.nodes).toContain(id("alias-loop", "main.ts", "T"));
  });
});

describe("analyze — Phase 2 multi-tokens", () => {
  it("creates a transparent member per provider and wires member deps", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("multi-token") });
    const PLUGINS = id("multi-token", "tokens.ts", "PLUGINS");
    const LOGGER = id("multi-token", "tokens.ts", "LOGGER");

    const transparent = [...r.graph.nodes.values()].filter((n) => n.transparent);
    expect(transparent).toHaveLength(2);

    const multiEdges = r.graph.edges.filter(
      (e) => e.from === PLUGINS && e.kind === "multi",
    );
    expect(multiEdges).toHaveLength(2);

    // PluginA member depends on LOGGER.
    const memberToLogger = r.graph.edges.some(
      (e) => e.to === LOGGER && transparent.some((m) => m.id === e.from),
    );
    expect(memberToLogger).toBe(true);
    expect(r.cycles).toHaveLength(0);
  });
});

describe("analyze — Phase 2 missing provider (i400)", () => {
  it("flags tokens the container cannot resolve, and only those", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("missing-provider") });
    const flagged = new Set(
      r.diagnostics.filter((d) => d.code === "i400").flatMap((d) => d.nodes ?? []),
    );

    // No provider at all, and — measured against the runtime — a default factory
    // that nothing can reach: auto-materialization needs `singleton`.
    expect(flagged).toContain(id("missing-provider", "tokens.ts", "ORPHAN"));
    expect(flagged).toContain(id("missing-provider", "tokens.ts", "WITH_DEFAULT"));

    // Reachable factories: declared via provide(), or singleton-materialized.
    expect(flagged).not.toContain(id("missing-provider", "tokens.ts", "DECLARED"));
    expect(flagged).not.toContain(id("missing-provider", "tokens.ts", "AUTO"));
    // A @Service class needs no provide() either.
    expect(flagged).not.toContain(id("missing-provider", "services.ts", "AppConfig"));
    expect(flagged.size).toBe(2);
  });

  it("does not flag an optional injection, but still records the edge", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("optional-edge") });
    const OPT = id("optional-edge", "main.ts", "OPT");
    const S = id("optional-edge", "main.ts", "Service");

    expect(r.diagnostics.filter((d) => d.code === "i400")).toHaveLength(0);
    const edge = r.graph.edges.find((e) => e.from === S && e.to === OPT);
    expect(edge?.optional).toBe(true);
  });
});

describe("analyze — Phase 2 make* injectables", () => {
  it("indexes makeInjectable classes and detects cycles through them", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("make-injectable") });
    expect(r.cycles).toHaveLength(1);
    expect(new Set(r.cycles[0]?.path)).toEqual(
      new Set([id("make-injectable", "a.ts", "_A"), id("make-injectable", "b.ts", "_B")]),
    );
  });
});
