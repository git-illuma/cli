import { NodeInjectable, nodeInject } from "@illuma/core";
// Imported under an ALIAS — must still resolve to a.ts's `Service` declaration,
// closing the Service <-> Helper cycle. Name-based matching would miss this.
import { Service as AppService } from "./a";

@NodeInjectable()
export class Helper {
  private readonly _service = nodeInject(AppService);
}
