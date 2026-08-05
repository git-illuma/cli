import { NodeContainer, NodeInjectable, NodeToken, nodeInject } from "@illuma/core";

// Auto-materialization builds the proto from `token.opts.factory`. With no
// factory it produces a proto that throws notFound at instantiation, so
// `singleton` alone does not make a token safe.
export const BARE = new NodeToken<string>("BARE", { singleton: true });

// With a factory the singleton really does resolve without a provider.
export const SAFE = new NodeToken<string>("SAFE", {
  singleton: true,
  factory: () => "safe",
});

@NodeInjectable()
export class Consumer {
  private readonly _bare = nodeInject(BARE);
  private readonly _safe = nodeInject(SAFE);
}

const container = new NodeContainer();
container.provide(Consumer);
container.bootstrap();
