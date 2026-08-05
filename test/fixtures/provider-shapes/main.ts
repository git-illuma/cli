import { NodeContainer, NodeToken, nodeInject } from "@illuma/core";

export const DEP = new NodeToken<string>("DEP", { factory: () => "dep" });

export const SHORTHAND = new NodeToken<string>("SHORTHAND");
export const METHOD = new NodeToken<string>("METHOD");
export const SPREAD = new NodeToken<string>("SPREAD");
export const IMPLEMENTED = new NodeToken<string>("IMPLEMENTED");
export const BY_REFERENCE = new NodeToken<string>("BY_REFERENCE");

// Hoisted options: core reads them the same as an inline literal.
const HOISTED_OPTS = { factory: () => "hoisted" };
export const HOISTED = new NodeToken<string>("HOISTED", HOISTED_OPTS);

const factory = () => `${nodeInject(DEP)}-shorthand`;
function makeByReference(): string {
  return `${nodeInject(DEP)}-by-reference`;
}
const spreadImpl = { value: "spread" };

const container = new NodeContainer();

// DEP carries its own factory, but a factory alone does not resolve — the token
// has to be declared for the container to build a proto that falls back on it.
container.provide(DEP);

// All four spellings core accepts via `"factory" in provider`.
container.provide({ provide: SHORTHAND, factory });
container.provide({
  provide: METHOD,
  factory() {
    return `${nodeInject(DEP)}-method`;
  },
});
container.provide({ provide: SPREAD, ...spreadImpl });
container.provide(IMPLEMENTED.implement({ factory: () => "implemented" }));
container.provide({ provide: BY_REFERENCE, factory: makeByReference });

container.bootstrap();
