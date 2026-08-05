import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  // Keep `illuma --version` in step with the published version; the release
  // workflow bumps package.json only.
  define: { __ILLUMA_CLI_VERSION__: JSON.stringify(pkg.version) },
  // index.ts -> programmatic API (library), cli.ts -> the `illuma` binary.
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  // ts-morph is heavy and not meant to be inlined; keep it external.
  external: ['ts-morph'],
  // tsup preserves the shebang in src/cli.ts and marks the output file executable.
  minify: false,
});
