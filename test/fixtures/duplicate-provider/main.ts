import { NodeContainer, NodeToken } from "@illuma/core";

export const DUPE = new NodeToken<string>("DUPE");
export const LATER = new NodeToken<string>("LATER");

const container = new NodeContainer();

// Two implementations for one token on one container → i100.
container.provide(DUPE.withValue("first"));
container.provide(DUPE.withValue("second"));

// Declaration first, implementation second: a deliberate no-op in core
// (`_registerSingleDeclaration` returns early), NOT an error.
container.provide(LATER);
container.provide(LATER.withValue("ok"));

container.bootstrap();
