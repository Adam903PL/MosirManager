import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { connectResident } from './client.js';
import { readConfig } from './logic.js';
import { createServer } from './server.js';

async function main() {
  const config = readConfig(process.env);
  const { db, userId } = await connectResident(config);
  const server = createServer(db, userId, config.maxPln);
  const transport = new StdioServerTransport();
  server.server.onclose = () => {
    db.auth.stopAutoRefresh();
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      db.auth.stopAutoRefresh();
      void server.close().finally(() => process.exit(0));
    });
  }
  await server.connect(transport);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Nie udało się uruchomić serwera MCP.');
  process.exit(1);
});
