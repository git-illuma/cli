import { NodeContainer, NodeToken } from "@illuma/core";

export const T = new NodeToken<string>("T");

const container = new NodeContainer();
container.provide(T.withAlias(T)); // self-alias → i201
container.bootstrap();
