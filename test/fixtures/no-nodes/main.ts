import type { Provider } from "@illuma/core";

// Illuma is on the import list, but nothing here declares a token or an
// injectable class. The index comes out empty for the same reason it would if
// we had failed to recognize a real registration, so the run reports its own
// lack of coverage instead of a clean bill of health.
export const providers: Provider[] = [];
