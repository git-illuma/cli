import { NodeContainer, NodeToken } from "@illuma/core";

export const TWICE = new NodeToken<string>("TWICE");
export const SPLIT = new NodeToken<string>("SPLIT");

const container = new NodeContainer();

// Declaring a factory-less token twice throws: the early return in
// `_registerSingleDeclaration` is guarded by `existing.hasFactory()`.
container.provide(TWICE);
container.provide(TWICE);

// Declaration then implementation is the supported split — never a duplicate.
container.provide(SPLIT);
container.provide(SPLIT.withValue("ok"));

container.bootstrap();
