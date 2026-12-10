import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const cwd = fileURLToPath(new URL('../', import.meta.url));
// Compiler output belongs to stderr: stdout is reserved for MCP JSON-RPC.
const build = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', cwd], {
  cwd,
  stdio: ['ignore', 2, 2],
});
if (build.status !== 0) process.exit(1);
await import('../dist/apps/mcp/src/index.js');
