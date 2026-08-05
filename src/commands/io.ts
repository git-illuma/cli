/**
 * Flush stdout before exiting: a pipe write is async, so a report handed to
 * `illuma lint --json | jq` is truncated at the pipe buffer if the process
 * exits without waiting for the drain.
 */
export function write(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    process.stdout.write(text, (error) => (error ? reject(error) : resolve()));
  });
}
