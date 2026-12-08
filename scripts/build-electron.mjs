// Bundles the Electron main process together with the server into one CommonJS file.
// Everything except Electron itself is inlined, so the packaged app ships no node_modules.
import { build } from 'esbuild';

await build({
  entryPoints: ['electron/main.ts'],
  outfile: 'dist/electron/main.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron'],
  sourcemap: 'linked',
  logLevel: 'info',
});
