// A project that compiles fine and uses no Illuma at all. Analyzing it finds
// nothing, which must not be reported as a clean run: the same empty index is
// what a mistyped --tsconfig produces.
export class Greeter {
  public greet(name: string): string {
    return `hello, ${name}`;
  }
}
