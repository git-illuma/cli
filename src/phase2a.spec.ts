import { describe, expect, it } from "bun:test";
import { analyze } from "./analyze";
import { id, tsconfigOf, withCode } from "./test-helpers";

describe("analyze — Phase 2a global token identity", () => {
  it("merges same-named global tokens into one node, keeping locals distinct", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("global-token-identity") });

    // Both `{ global: true }` declarations collapse onto the registry name.
    expect(r.graph.nodes.has("@global#SHARED")).toBe(true);
    expect(r.graph.nodes.has(id("global-token-identity", "a.ts", "SHARED"))).toBe(false);
    expect(r.graph.nodes.has(id("global-token-identity", "b.ts", "SHARED_ALIAS"))).toBe(
      false,
    );

    // Non-global same-named tokens must still be two nodes (Phase 1 behaviour).
    expect(r.graph.nodes.has(id("global-token-identity", "a.ts", "LOCAL"))).toBe(true);
    expect(r.graph.nodes.has(id("global-token-identity", "b.ts", "LOCAL"))).toBe(true);
  });

  it("does not report a missing provider across two global declarations", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("global-token-identity") });

    // Provided via a.ts's binding, injected via b.ts's — one node, so resolvable.
    const consumer = id("global-token-identity", "main.ts", "Consumer");
    expect(
      r.graph.edges.some((e) => e.from === consumer && e.to === "@global#SHARED"),
    ).toBe(true);
    expect(withCode(r.diagnostics, "i400")).toHaveLength(0);
  });

  it("flags a global name reused under a different token class as i600", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("global-token-conflict") });
    const i600 = withCode(r.diagnostics, "i600");

    expect(i600).toHaveLength(1);
    expect(i600[0]?.severity).toBe("error");
    // Core interpolates `constructor.name`, i.e. the Impl classes — mirror it.
    expect(i600[0]?.message).toBe(
      'Global token "DUP" is already registered as NodeTokenImpl; cannot redeclare it as MultiNodeTokenImpl.',
    );
  });
});

describe("analyze — Phase 2a well-formedness", () => {
  it("flags an undecorated class at both provide and inject sites", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("undecorated-class") });
    const i102 = withCode(r.diagnostics, "i102");

    // One for `nodeInject(Plain)`, one for `provide(Plain)`.
    expect(i102).toHaveLength(2);
    for (const d of i102) {
      expect(d.severity).toBe("error");
      expect(d.message).toContain('Cannot use constructor for token "Plain"');
    }
  });

  it("reports the same bad class as i200 when it sits in an alias position", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("undecorated-class") });
    const i200 = withCode(r.diagnostics, "i200");

    expect(i200).toHaveLength(1);
    expect(i200[0]?.message).toContain('Invalid alias target "Plain"');
  });

  it("flags a second implementation but not declaration-then-implementation", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("duplicate-provider") });
    const i100 = withCode(r.diagnostics, "i100");

    expect(i100).toHaveLength(1);
    expect(i100[0]?.severity).toBe("error");
    expect(i100[0]?.nodes).toContain(id("duplicate-provider", "main.ts", "DUPE"));
    // LATER is declared then implemented — a no-op in core, so never reported.
    expect(i100[0]?.message).not.toContain("LATER");
  });

  it("flags a provider object with no implementation, but not a bare token", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("invalid-provider") });
    const i103 = withCode(r.diagnostics, "i103");

    expect(i103).toHaveLength(1);
    expect(i103[0]?.severity).toBe("error");
    expect(i103[0]?.message).toContain("neither a NodeToken nor MultiNodeToken");
  });

  it("keeps well-formed fixtures clean", async () => {
    const r = await analyze({ tsconfig: tsconfigOf("providers") });
    for (const code of ["i100", "i102", "i103", "i200", "i600"]) {
      expect(withCode(r.diagnostics, code)).toHaveLength(0);
    }
  });
});
