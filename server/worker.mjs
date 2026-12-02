import { setTimeout } from 'node:timers/promises';
import { openDatabase } from './db.mjs';
import { bootstrap } from './bootstrap.mjs';
import { collectEnabled } from './connectors.mjs';

const env = process.env;
const db = await openDatabase({ url: env.DATABASE_URL, file: env.SQLITE_PATH });
await bootstrap(db, env);
const interval = Number(env.COLLECTION_INTERVAL_MINUTES || 60);
if (!Number.isFinite(interval) || interval < 5 || interval > 1440) throw new Error('Collection interval must be between 5 and 1440 minutes.');
const once = process.argv.includes('--once');
const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop.abort());
try {
  do {
    const results = await collectEnabled(db, env);
    console.log(JSON.stringify({ at: new Date().toISOString(), sources: results }));
    if (once) {
      if (results.some(row => row.status === 'error')) process.exitCode = 1;
      break;
    }
    await setTimeout(interval * 60_000, undefined, { signal: stop.signal }).catch(error => {
      if (error.name !== 'AbortError') throw error;
    });
  } while (!stop.signal.aborted);
} finally {
  await db.close();
}
