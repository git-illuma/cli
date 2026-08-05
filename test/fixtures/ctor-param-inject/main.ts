import { NodeContainer, NodeInjectable, NodeToken, nodeInject } from "@illuma/core";

export const DEP = new NodeToken<string>("DEP", { factory: () => "dep" });

@NodeInjectable()
export class Consumer {
  // A parameter default runs during construction, exactly like a field
  // initializer, so it is a dependency edge.
  constructor(public readonly dep: string = nodeInject(DEP)) {}
}

const container = new NodeContainer();
container.provide(DEP); // a default factory is only reachable once declared
container.provide(Consumer);
container.bootstrap();
