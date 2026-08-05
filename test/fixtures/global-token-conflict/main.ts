import { MultiNodeToken, NodeToken } from "@illuma/core";

export const AS_SINGLE = new NodeToken<string>("DUP", { global: true });

// Same global name, different token class: the registry rejects this at module
// evaluation — before any container exists.
export const AS_MULTI = new MultiNodeToken<string>("DUP", { global: true });
