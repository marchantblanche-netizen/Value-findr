import { matchProduct, now } from './domain.mjs';
import { audit, captureListing, sourceDefinitions } from './store.mjs';

// A connector consumes an authorised, normalised JSON feed. Other adapters can
// implement collect() and return the same rows without touching the database.
export function authorisedFeed(id, env, transport = fetch) {
  const prefix = 'FEED_' + id.toUpperCase().replaceAll('-', '_');
  const url = env[prefix + '_URL'];
  if (!url) return null;
  const token = env[prefix + '_TOKEN'];
  const target = URL.parse(url);
  if (!target || target.protocol !== 'https:' || target.username || target.password) throw new Error('Approved feed must use an HTTPS URL.');
  return {
    async collect(etag) {
      const headers = { Accept: 'application/json' };
      if (token) headers.Authorization = 'Bearer ' + token;
      if (etag) headers['If-None-Match'] = etag;
      let response;
      try {
        response = await transport(target, { headers, signal: AbortSignal.timeout(15000), redirect: 'error' });
      } catch {
        throw new Error('Approved feed was unreachable, redirected, or timed out.');
      }
      if (response.status === 304) return { unchanged: true };
      if (!response.ok) throw new Error('Approved feed returned HTTP ' + response.status + '.');
      const reader = response.body.getReader();
      const chunks = [];
      let bytes = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 2_000_000) {
          await reader.cancel();
          throw new Error('Approved feed exceeded 2 MB.');
        }
        chunks.push(value);
      }
      let payload;
      try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { throw new Error('Approved feed did not return valid JSON.'); }
      if (!Array.isArray(payload?.listings) || payload.listings.length > 1000) throw new Error('Approved feed must return a listings array with up to 1,000 rows.');
      return { rows: payload.listings, etag: response.headers.get('etag') };
    }
  };
}

export const connectorFactories = new Map(sourceDefinitions.filter(([id]) => id !== 'manual').map(([id]) =>
  [id, (env, transport) => authorisedFeed(id, env, transport)]));

export async function collectSource(db, source, env, transport) {
  const attempted = now();
  try {
    const adapter = connectorFactories.get(source.id)?.(env, transport);
    if (!adapter) throw new Error('Configure an authorised feed URL for this source.');
    const feed = await adapter.collect(source.etag);
    return await db.transaction(async tx => {
      const current = await tx.get('SELECT * FROM sources WHERE id = ?', source.id);
      if (!current.enabled || (current.last_attempt && current.last_attempt > attempted) || current.etag !== source.etag) {
        return { id: source.id, status: 'skipped', count: 0 };
      }
      const products = feed.unchanged ? [] : await tx.all('SELECT * FROM products WHERE demo = 0 AND owner_org IS NULL');
      let count = 0;
      let skipped = 0;
      const ids = new Set();
      for (const row of feed.rows ?? []) {
        if (!row || typeof row.external_id !== 'string' || !row.external_id.trim() || ids.has(row.external_id.trim())) {
          skipped++;
          continue;
        }
        ids.add(row.external_id.trim());
        const product = matchProduct(products, row);
        if (!product) { skipped++; continue; }
        try {
          await captureListing(tx, { ...row, source_id: source.id, product_id: product.id }, 0, null, { collector: true });
          count++;
        } catch (error) {
          if (!error.status || error.status >= 500) throw error;
          skipped++;
        }
      }
      const warning = skipped ? skipped + ' unmatched, duplicate or invalid listing(s) skipped.' : null;
      await tx.run('UPDATE sources SET last_attempt = ?, last_success = ?, last_error = ?, etag = ? WHERE id = ?',
        attempted, now(), feed.unchanged ? current.last_error : warning, skipped ? null : feed.unchanged ? current.etag : feed.etag, source.id);
      await audit(tx, null, 'connector.collected', source.id);
      return { id: source.id, status: feed.unchanged ? 'unchanged' : 'collected', count, skipped };
    });
  } catch (error) {
    const message = error instanceof Error && /^(Approved feed|Configure an authorised)/.test(error.message) ? error.message : 'Collection failed while processing the feed.';
    await db.transaction(tx => tx.run('UPDATE sources SET last_attempt = ?, last_error = ? WHERE id = ? AND (last_attempt IS NULL OR last_attempt <= ?)',
      attempted, message, source.id, attempted));
    return { id: source.id, status: 'error', message };
  }
}

export async function collectEnabled(db, env, transport) {
  const enabled = await db.read(tx => tx.all('SELECT * FROM sources WHERE enabled = 1'));
  return Promise.all(enabled.map(source => collectSource(db, source, env, transport)));
}
