import { NodeInjectable } from "@illuma/core";

// A SECOND, unrelated class also named `Service`. It must NOT be merged with
// a.ts's `Service` (different declaration site) and has no dependencies, so it
// must not appear in any cycle.
@NodeInjectable()
export class Service {
  public readonly standalone = true;
}
