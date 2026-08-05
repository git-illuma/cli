import { NodeContainer, NodeInjectable, NodeToken, nodeInject } from "@illuma/core";

// Never passed through @NodeInjectable/@Service/@Scoped/make*, so it has no
// entry in the ctor->token registry and Illuma rejects every use of it.
export class Plain {}

export const TOK = new NodeToken<Plain>("TOK");

@NodeInjectable()
export class Consumer {
  private readonly _p = nodeInject(Plain); // i102
}

const container = new NodeContainer();
container.provide(Plain); // i102
container.provide({ provide: TOK, alias: Plain }); // i200 — alias position
container.provide(Consumer);
container.bootstrap();
