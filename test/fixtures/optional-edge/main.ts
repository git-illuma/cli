import { NodeInjectable, NodeToken, nodeInject } from "@illuma/core";

// No provider for OPT — but it is injected optionally, so it must NOT be a
// missing-provider warning, while the edge itself is still recorded.
export const OPT = new NodeToken<string>("OPT");

@NodeInjectable()
export class Service {
  private readonly _opt = nodeInject(OPT, { optional: true });
}
