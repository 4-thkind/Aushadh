import path from 'node:path';
import { buildApp } from './app';
import { ROOT } from './config';
import { Store } from './store';
const store = new Store(
  path.join(process.env.AUSHADH_DATA_DIR ?? path.join(ROOT, 'runtime'), 'aushadh.db'),
);
const app = await buildApp(store, { logger: true });
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, async () => {
    await app.close();
    store.close();
    process.exit(0);
  });
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 4310) });
