import { createApp } from './app.ts';
import { config } from './config.ts';

const app = await createApp(config);
const port = await app.listen(config.port);
console.log(`Krikbuzz Live server on http://localhost:${port}`);
console.log(`Database: ${config.databaseUrl ? 'Postgres' : `embedded (${config.dataDir})`}. Redis: ${config.redisUrl ? 'on' : 'off'}.`);
console.log(app.llm.enabled ? `AI: ${app.llm.names.join(', ')}` : 'AI: no key set. Commentary, answers and moderation use the built-in rules.');

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    await app.close().catch((e) => console.error(e));
    process.exit(0);
  });
}
