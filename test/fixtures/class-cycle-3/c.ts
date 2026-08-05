import { NodeInjectable, nodeInject } from "@illuma/core";
import { ServiceA } from "./a";

@NodeInjectable()
export class ServiceC {
  private readonly _a = nodeInject(ServiceA);
}
