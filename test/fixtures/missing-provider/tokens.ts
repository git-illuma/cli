import { NodeToken } from "@illuma/core";

// No provider anywhere → flagged i400.
export const ORPHAN = new NodeToken<string>("ORPHAN");

// A default factory alone does NOT make a token resolvable: auto-materialization
// requires `singleton`, and without a `provide()` the container never builds a
// proto that could fall back on `opts.factory`. Measured — the runtime throws.
export const WITH_DEFAULT = new NodeToken<string>("WITH_DEFAULT", {
  factory: () => "default",
});

// Declared with `provide()`, so its own factory is reachable → not flagged.
export const DECLARED = new NodeToken<string>("DECLARED", {
  factory: () => "declared",
});

// Singleton + factory auto-materializes at the root → not flagged.
export const AUTO = new NodeToken<string>("AUTO", {
  singleton: true,
  factory: () => "auto",
});
