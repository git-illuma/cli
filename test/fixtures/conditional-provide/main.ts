import { NodeContainer, NodeToken } from "@illuma/core";

export const LOG = new NodeToken<string>("LOG");

const container = new NodeContainer();

// Mutually exclusive arms: exactly one runs, so this is not a duplicate.
if (process.env.NODE_ENV === "production") {
  container.provide(LOG.withValue("prod"));
} else {
  container.provide(LOG.withValue("dev"));
}

container.bootstrap();
