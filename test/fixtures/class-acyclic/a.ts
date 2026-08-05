import { NodeInjectable, nodeInject } from "@illuma/core";
import { ServiceB } from "./b";
import { ServiceC } from "./c";

@NodeInjectable()
export class ServiceA {
  private readonly _b = nodeInject(ServiceB);
  private readonly _c = nodeInject(ServiceC);
}
