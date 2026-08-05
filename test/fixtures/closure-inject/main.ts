import { NodeContainer, NodeInjectable, nodeInject } from "@illuma/core";

@NodeInjectable()
export class A {
  // Stored, not called: the probe never runs it, so the runtime records no
  // dependency on B and there is no cycle to report.
  private readonly _lazyB = () => nodeInject(B);

  public useB(): B {
    return this._lazyB();
  }
}

@NodeInjectable()
export class B {
  private readonly _a = nodeInject(A);
}

const container = new NodeContainer();
container.provide(A);
container.provide(B);
container.bootstrap();
