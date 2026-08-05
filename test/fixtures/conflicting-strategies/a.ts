import { NodeInjectable, nodeInject } from "@illuma/core";
import { ServiceB } from "./b";

@NodeInjectable()
export class ServiceA {
  // Invalid: `self` and `skipSelf` together — runtime throws i202.
  private readonly _b = nodeInject(ServiceB, { self: true, skipSelf: true });
}
