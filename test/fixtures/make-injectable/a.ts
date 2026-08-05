import { makeInjectable, nodeInject } from "@illuma/core";
import { B } from "./b";

// Decorator-free injectable; cycles through B via the make* wrapper.
class _A {
  public readonly b = nodeInject(B);
}

export type A = _A;
export const A = makeInjectable(_A);
