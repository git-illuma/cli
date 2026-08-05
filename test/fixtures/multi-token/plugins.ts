import { NodeInjectable, nodeInject } from "@illuma/core";
import { LOGGER } from "./tokens";

@NodeInjectable()
export class PluginA {
  private readonly _log = nodeInject(LOGGER);
}

@NodeInjectable()
export class PluginB {
  public readonly name = "b";
}
