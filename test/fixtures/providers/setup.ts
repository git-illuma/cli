import { NodeContainer, nodeInject } from "@illuma/core";
import { UserService } from "./impl";
import { CONFIG, DB, PRIMARY_DB, SERVICE } from "./tokens";

const container = new NodeContainer();

container.provide(CONFIG.withValue("postgres://localhost")); // value — leaf
container.provide(DB.withFactory(() => ({ cfg: nodeInject(CONFIG) }))); // factory — DB -> CONFIG
container.provide(SERVICE.withClass(UserService)); // useClass — SERVICE -> DB (UserService injects DB)
container.provide(PRIMARY_DB.withAlias(DB)); // alias — PRIMARY_DB -> DB

container.bootstrap();
