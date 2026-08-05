import { NodeInjectable, nodeInject } from "@illuma/core";
import { Helper } from "./b";

// One of two classes named `Service`. This one depends on Helper.
@NodeInjectable()
export class Service {
  private readonly _helper = nodeInject(Helper);
}
