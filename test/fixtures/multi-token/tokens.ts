import { MultiNodeToken, NodeToken } from "@illuma/core";

export const PLUGINS = new MultiNodeToken<unknown>("PLUGINS");
export const LOGGER = new NodeToken<string>("LOGGER");
