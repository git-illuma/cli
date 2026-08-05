import { NodeToken } from "@illuma/core";

// Declared here AND in b.ts under the same global name. The runtime registry
// returns the first instance, so both bindings denote ONE object.
export const SHARED = new NodeToken<string>("SHARED", { global: true });

// Control: not global, so this stays distinct from b.ts's same-named token.
export const LOCAL = new NodeToken<string>("LOCAL");
