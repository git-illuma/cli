import { NodeInjectable, nodeInject } from "@illuma/core";
import { ServiceA } from "./a";

@NodeInjectable()
export class ServiceB {
  private readonly _a = nodeInject(ServiceA);

  public world(): string {
    return this._a.hello();
  }
}
