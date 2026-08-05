import { NodeContainer, NodeToken } from "@illuma/core";

export const NO_IMPL = new NodeToken<string>("NO_IMPL");
export const OK = new NodeToken<string>("OK");

const container = new NodeContainer();

// `extractProvider` accepts only value/factory/useClass/alias — a provider
// object carrying none of them throws i103.
container.provide({ provide: NO_IMPL } as never);

// The bare-token form is the legitimate way to declare without implementing.
container.provide(OK);

container.bootstrap();
