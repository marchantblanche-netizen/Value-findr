import { insert, sourceDefinitions } from './store.mjs';
import { createUser } from './auth.mjs';
import { seedDemo } from './demo.mjs';

export async function bootstrap(db, env) {
  const demoEnabled = env.DEMO_DATA === '1';
  const usingDefaultDemo = demoEnabled && !env.ADMIN_EMAIL && !env.ADMIN_PASSWORD;
  if (usingDefaultDemo && (env.SECURE_COOKIES === '1' || (env.HOST && !['localhost', '127.0.0.1', '::1'].includes(env.HOST)))) {
    throw new Error('Set a unique admin email and password to enable sample data on a shared server.');
  }
  await db.transaction(async tx => {
    await tx.run('INSERT INTO organisations (id, name) VALUES (?, ?) ON CONFLICT DO NOTHING', 'cashcon', 'Cash Converters');
    const branch = { id: 'springs-mall', organisation_id: 'cashcon', name: 'Cash Converters Springs Mall',
      reference: 'Section 1422', province: 'Gauteng', city: 'Springs' };
    if (!await tx.get('SELECT id FROM branches WHERE id = ?', branch.id)) await insert(tx, 'branches', branch);
    for (const [id, name, kind, quality] of sourceDefinitions) {
      await tx.run('INSERT INTO sources (id, name, kind, quality) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', id, name, kind, quality);
    }
    if (!await tx.get('SELECT id FROM users LIMIT 1')) {
      const email = usingDefaultDemo ? 'demo@valuefindr.test' : env.ADMIN_EMAIL;
      const password = usingDefaultDemo ? 'ValueFindr-Demo-1422' : env.ADMIN_PASSWORD;
      if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD before the first start.');
      await createUser(tx, { email, password, role: 'admin' }, branch.id);
    }
    if (demoEnabled && !await tx.get('SELECT id FROM products WHERE demo = 1 LIMIT 1')) await seedDemo(tx, branch);
  });
}
