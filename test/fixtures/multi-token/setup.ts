import { NodeContainer } from "@illuma/core";
import { PluginA, PluginB } from "./plugins";
import { LOGGER, PLUGINS } from "./tokens";

const container = new NodeContainer();

container.provide(LOGGER.withValue("log"));
container.provide(PLUGINS.withClass(PluginA));
container.provide(PLUGINS.withClass(PluginB));

container.bootstrap();
