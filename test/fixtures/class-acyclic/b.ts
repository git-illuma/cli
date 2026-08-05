import { NodeInjectable, nodeInject } from "@illuma/core";
import { ServiceC } from "./c";

@NodeInjectable()
export class ServiceB {
  private readonly _c = nodeInject(ServiceC);
}
