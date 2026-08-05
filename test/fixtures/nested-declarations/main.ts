import { NodeContainer, NodeInjectable, NodeToken, nodeInject } from "@illuma/core";

// Declared inside a namespace: still a real token and a real injectable.
export namespace Wiring {
  export const SETTING = new NodeToken<string>("SETTING", {
    factory: () => "setting",
  });

  @NodeInjectable()
  export class Inner {
    public readonly setting = nodeInject(SETTING);
  }
}

const container = new NodeContainer();
container.provide(Wiring.SETTING); // a default factory is only reachable once declared
container.provide(Wiring.Inner);
container.bootstrap();
