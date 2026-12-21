import { describe, expect, it } from "bun:test";
import type { DepGraph, EdgeKind, GraphEdge, GraphNode, NodeId } from "../types";
import { findCycles } from "./cycles";

function node(id: NodeId, over: Partial<GraphNode> = {}): GraphNode {
  return {
    id,
    displayName: id,
    kind: "class",
    isMulti: false,
    singleton: false,
    transparent: false,
    hasProvider: true,
    ...over,
  };
}

function edge(from: NodeId, to: NodeId, kind: EdgeKind = "sync"): GraphEdge {
  return {
    from,
    to,
    kind,
    optional: false,
    self: false,
    skipSelf: false,
    confidence: "scanned-static",
  };
}

function graph(nodes: GraphNode[], edges: GraphEdge[]): DepGraph {
  return { nodes: new Map(nodes.map((n) => [n.id, n])), edges };
}

describe("findCycles", () => {
  it("finds a simple two-node cycle A <-> B", () => {
    const g = graph([node("A"), node("B")], [edge("A", "B"), edge("B", "A")]);
    const cycles = findCycles(g);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.path).toEqual(["A", "B", "A"]);
  });

  it("returns no cycles for an acyclic chain A -> B -> C", () => {
    const g = graph([node("A"), node("B"), node("C")], [edge("A", "B"), edge("B", "C")]);
    expect(findCycles(g)).toHaveLength(0);
  });

  it("finds a longer cycle A -> B -> C -> A", () => {
    const g = graph(
      [node("A"), node("B"), node("C")],
      [edge("A", "B"), edge("B", "C"), edge("C", "A")],
    );
    const cycles = findCycles(g);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.path).toEqual(["A", "B", "C", "A"]);
  });

  it("de-duplicates the same cycle reached from different entry points", () => {
    // D points into the cycle but is not part of it.
    const g = graph(
      [node("A"), node("B"), node("D")],
      [edge("D", "A"), edge("A", "B"), edge("B", "A")],
    );
    const cycles = findCycles(g);
    expect(cycles).toHaveLength(1);
  });

  it("ignores edges to undiscovered (missing-provider) nodes", () => {
    const g = graph([node("A")], [edge("A", "GHOST")]);
    expect(findCycles(g)).toHaveLength(0);
  });

  describe("injectDefer / async are cycle-breaking seams", () => {
    it("default: a cycle closed by a defer edge is NOT reported", () => {
      const g = graph([node("A"), node("B")], [edge("A", "B"), edge("B", "A", "defer")]);
      expect(findCycles(g)).toHaveLength(0);
    });

    it("strict: the same defer cycle IS reported", () => {
      const g = graph([node("A"), node("B")], [edge("A", "B"), edge("B", "A", "defer")]);
      expect(findCycles(g, true)).toHaveLength(1);
    });

    it("default: a cycle closed by an async edge is NOT reported", () => {
      const g = graph([node("A"), node("B")], [edge("A", "B"), edge("B", "A", "async")]);
      expect(findCycles(g)).toHaveLength(0);
    });
  });

  describe("transparent (multi-member) exemption", () => {
    it("default: a cycle made only of transparent nodes is dropped", () => {
      const g = graph(
        [node("A", { transparent: true }), node("B", { transparent: true })],
        [edge("A", "B"), edge("B", "A")],
      );
      expect(findCycles(g)).toHaveLength(0);
    });

    it("strict: the same transparent cycle is reported", () => {
      const g = graph(
        [node("A", { transparent: true }), node("B", { transparent: true })],
        [edge("A", "B"), edge("B", "A")],
      );
      expect(findCycles(g, true)).toHaveLength(1);
    });

    it("a mixed cycle with at least one non-transparent node IS reported in parity", () => {
      const g = graph(
        [node("A", { transparent: true }), node("B", { transparent: false })],
        [edge("A", "B"), edge("B", "A")],
      );
      expect(findCycles(g)).toHaveLength(1);
    });
  });

  it("finds two independent cycles", () => {
    const g = graph(
      [node("A"), node("B"), node("C"), node("D")],
      [edge("A", "B"), edge("B", "A"), edge("C", "D"), edge("D", "C")],
    );
    expect(findCycles(g)).toHaveLength(2);
  });
});
