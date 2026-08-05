/** A position in the analyzed project, as reported to the user. */
export interface SourceLoc {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}
