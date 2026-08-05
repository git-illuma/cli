import { makeInjectable, nodeInject } from "@illuma/core";
import { A } from "./a";

class _B {
  public readonly a = nodeInject(A);
}

export type B = _B;
export const B = makeInjectable(_B);
