import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function openDatabase({ url, file = './data/valuefindr.sqlite' } = {}) {
  let raw;
  let close;
  if (url) {
    const postgres = await import('pg');
    const Pool = postgres.Pool ?? postgres.default?.Pool;
    if (typeof Pool !== 'function') throw new Error('PostgreSQL Pool driver is unavailable.');
    const pool = new Pool({ connectionString: url });
    raw = async work => {
      const client = await pool.connect();
      const query = (sql, params = []) => {
        let index = 0;
        return client.query(sql.replaceAll('?', () => '$' + ++index), params);
      };
      try {
        return await work({
          exec: sql => client.query(sql),
          all: async (sql, ...args) => (await query(sql, args)).rows,
          run: async (sql, ...args) => (await query(sql, args)).rowCount
        });
      } finally {
        client.release();
      }
    };
    close = () => pool.end();
  } else {
    if (file !== ':memory:') await mkdir(dirname(file), { recursive: true });
    const sqlite = new DatabaseSync(file);
    sqlite.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000');
    let pending = Promise.resolve();
    raw = work => {
      const result = pending.then(() => work({
        exec: sql => sqlite.exec(sql),
        all: (sql, ...args) => sqlite.prepare(sql).all(...args),
        run: (sql, ...args) => sqlite.prepare(sql).run(...args).changes
      }));
      pending = result.catch(() => {});
      return result;
    };
    close = async () => { await pending; sqlite.close(); };
  }
  const wrap = work => raw(tx => work({
    ...tx,
    get: async (...args) => (await tx.all(...args))[0]
  }));
  const transaction = work => wrap(async tx => {
    await tx.exec(url ? 'BEGIN' : 'BEGIN IMMEDIATE');
    try {
      // Serialize writes across collector and API processes.
      if (url) await tx.exec('SELECT pg_advisory_xact_lock(27392142)');
      const result = await work(tx);
      await tx.exec('COMMIT');
      return result;
    } catch (error) {
      await tx.exec('ROLLBACK');
      throw error;
    }
  });
  await transaction(async tx => {
    await tx.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
    const directory = new URL('../migrations/', import.meta.url);
    for (const name of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
      if (await tx.get('SELECT name FROM schema_migrations WHERE name = ?', name)) continue;
      await tx.exec(await readFile(new URL(name, directory), 'utf8'));
      await tx.run('INSERT INTO schema_migrations (name) VALUES (?)', name);
    }
  });
  return { read: wrap, transaction, close };
}
