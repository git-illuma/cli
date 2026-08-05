import { NodeContainer, NodeInjectable, nodeInject } from "@illuma/core";
import { SHARED } from "./a";
import { SHARED_ALIAS } from "./b";

@NodeInjectable()
export class Consumer {
  // Injected through b.ts's binding...
  private readonly _v = nodeInject(SHARED_ALIAS);
}

const container = new NodeContainer();
// ...but provided through a.ts's binding. Same node at runtime, so no i400.
container.provide(SHARED.withValue("value"));
container.provide(Consumer);
container.bootstrap();
