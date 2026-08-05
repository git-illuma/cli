import { NodeInjectable, nodeInject } from "@illuma/core";
import { ServiceB } from "./b";

@NodeInjectable()
export class ServiceA {
  private readonly _b = nodeInject(ServiceB);

  public hello(): string {
    return this._b.world();
  }
}
