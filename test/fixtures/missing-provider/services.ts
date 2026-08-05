import { NodeContainer, NodeInjectable, nodeInject, Service } from "@illuma/core";
import { AUTO, DECLARED, ORPHAN, WITH_DEFAULT } from "./tokens";

// Singleton class auto-materializes without provide() → must NOT be flagged.
@Service()
export class AppConfig {
  public readonly env = "prod";
}

@NodeInjectable()
export class Consumer {
  private readonly _orphan = nodeInject(ORPHAN); // no provider at all → i400
  private readonly _def = nodeInject(WITH_DEFAULT); // factory but unreachable → i400
  private readonly _declared = nodeInject(DECLARED); // declared → ok
  private readonly _auto = nodeInject(AUTO); // singleton + factory → ok
  private readonly _cfg = nodeInject(AppConfig); // singleton class → ok
}

const container = new NodeContainer();
container.provide(DECLARED);
container.provide(Consumer);
container.bootstrap();
