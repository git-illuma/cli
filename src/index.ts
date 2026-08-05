/** Programmatic API for @illuma/cli. */
export { analyze } from "./analyze";
export { findCycles } from "./graph/cycles";
export { renderHuman } from "./report/human";
export { renderJson } from "./report/json";
export * from "./types";

/** Thrown by not-yet-implemented surfaces (e.g. the Phase 4 hybrid mode). */
export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}
