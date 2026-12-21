import { InjectionError, NodeToken } from "@illuma/core";
import { describe, expect, it } from "bun:test";
import { analyze } from "./analyze";
import { formatCycleMessage } from "./report/format";
import { id, tsconfigOf } from "./test-helpers";

describe("analyze — Phase 1 (decorated class cycles)", () => {
  it("detects a 2-node class cycle (A <-> B)", async () => {
    const result = await analyze({ tsconfig: tsconfigOf("class-cycle-2") });
    expect(result.cycles).toHaveLength(1);
    expect(new Set(result.cycles[0]?.path)).toEqual(
      new Set([
        id("class-cycle-2", "a.ts", "ServiceA"),
        id("class-cycle-2", "b.ts", "ServiceB"),
      ]),
    );
  });

  it("detects a 3-node class cycle (A -> B -> C -> A)", async () => {
    const result = await analyze({ tsconfig: tsconfigOf("class-cycle-3") });
    expect(result.cycles).toHaveLength(1);
    expect(new Set(result.cycles[0]?.path)).toEqual(
      new Set([
        id("class-cycle-3", "a.ts", "ServiceA"),
        id("class-cycle-3", "b.ts", "ServiceB"),
        id("class-cycle-3", "c.ts", "ServiceC"),
      ]),
    );
  });

  it("reports no cycle for an acyclic graph (A -> B -> C)", async () => {
    const result = await analyze({ tsconfig: tsconfigOf("class-acyclic") });
    expect(result.cycles).toHaveLength(0);
    expect(result.graph.nodes.size).toBe(3);
  });
});

describe("analyze — token identity (by declaration, not name)", () => {
  it("resolves an aliased import to the same node, and keeps same-named classes distinct", async () => {
    const result = await analyze({ tsconfig: tsconfigOf("token-identity") });

    // Both `Service` classes exist as distinct nodes; `Helper` too.
    const ids = [...result.graph.nodes.keys()];
    expect(ids).toContain(id("token-identity", "a.ts", "Service"));
    expect(ids).toContain(id("token-identity", "c.ts", "Service"));
    expect(ids).toContain(id("token-identity", "b.ts", "Helper"));
    expect(result.graph.nodes.size).toBe(3);

    // Exactly one cycle: a.ts Service <-> Helper (resolved through the alias).
    expect(result.cycles).toHaveLength(1);
    expect(new Set(result.cycles[0]?.path)).toEqual(
      new Set([
        id("token-identity", "a.ts", "Service"),
        id("token-identity", "b.ts", "Helper"),
      ]),
    );
    // c.ts Service must not be in the cycle.
    expect(result.cycles[0]?.path).not.toContain(id("token-identity", "c.ts", "Service"));
  });
});

describe("analyze — diagnostics", () => {
  it("flags self + skipSelf as i202", async () => {
    const result = await analyze({ tsconfig: tsconfigOf("conflicting-strategies") });
    const i202 = result.diagnostics.filter((d) => d.code === "i202");
    expect(i202).toHaveLength(1);
    expect(i202[0]?.severity).toBe("error");
    expect(result.cycles).toHaveLength(0);
  });
});

describe("output contract matches @illuma/core", () => {
  it("formatCycleMessage equals InjectionError.circularDependency().message", () => {
    const a = new NodeToken("_ServiceA");
    const b = new NodeToken("_ServiceB");
    const expected = InjectionError.circularDependency(a, [a, b, a]).message;

    const got = formatCycleMessage([
      "NodeToken[_ServiceA]",
      "NodeToken[_ServiceB]",
      "NodeToken[_ServiceA]",
    ]);

    expect(got).toBe(expected);
  });
});
