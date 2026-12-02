import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createApp } from '../server/main.mjs';
import { today } from '../server/domain.mjs';

test('Google sign-up verifies signed identity, prevents replay, and isolates personal data', async t => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fixture-key', alg: 'RS256' };
  let nonce, challenge, wrongAudience = false, subject = 'google-user-1', email = 'person@example.test';
  const client = 'test-client';
  const jwt = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const fakeGoogle = async (url, options) => {
    if (url.endsWith('/certs')) return Response.json({ keys: [jwk] }, { headers: { 'Cache-Control': 'max-age=300' } });
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.equal(options.body.get('code'), 'test-code');
    assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), challenge);
    const clock = Math.floor(Date.now() / 1000);
    const signed = jwt({ alg: 'RS256', kid: jwk.kid }) + '.' + jwt({ iss: 'https://accounts.google.com', sub: subject,
      exp: clock + 300, iat: clock, nonce, aud: wrongAudience ? 'wrong' : client, email, email_verified: true });
    return Response.json({ id_token: signed + '.' + sign('RSA-SHA256', Buffer.from(signed), privateKey).toString('base64url') });
  };
  const { server, db } = await createApp({ SQLITE_PATH: ':memory:', DEMO_DATA: '1',
    APP_ORIGIN: 'http://localhost:4173', GOOGLE_CLIENT_ID: client, GOOGLE_CLIENT_SECRET: 'fixture-secret' }, { googleFetch: fakeGoogle });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (path, { method = 'GET', session, body } = {}) => fetch(origin + '/api/' + path, {
    redirect: 'manual', method, headers: { ...(session ? { Cookie: session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  async function start() {
    const response = await request('auth/google/start');
    assert.equal(response.status, 303);
    const location = new URL(response.headers.get('Location'));
    assert.equal(location.origin, 'https://accounts.google.com');
    assert.equal(location.searchParams.get('redirect_uri'), 'http://localhost:4173/api/auth/google/callback');
    assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
    nonce = location.searchParams.get('nonce');
    challenge = location.searchParams.get('code_challenge');
    const state = location.searchParams.get('state');
    assert.match(response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax/);
    return { session: response.headers.get('Set-Cookie').split(';')[0], path: 'auth/google/callback?code=test-code&state=' + state };
  }
  const attempt = await start();
  assert.equal((await request(attempt.path)).headers.get('Location'), '/?google=expired');
  const success = await request(attempt.path, attempt);
  assert.equal(success.headers.get('Location'), '/?workspace=live#dashboard');
  assert.equal((await request(attempt.path, attempt)).headers.get('Location'), '/?google=expired');
  const privateSession = success.headers.getSetCookie().find(text => text.startsWith('vf_session=')).split(';')[0];
  const privateUser = (await (await request('session', { session: privateSession })).json()).user;
  assert.equal(privateUser.email, email);
  assert.notEqual(privateUser.branch_id, 'springs-mall');
  const adminLogin = await request('session', { method: 'POST', body: { email: 'demo@valuefindr.test', password: 'ValueFindr-Demo-1422' } });
  const admin = adminLogin.headers.get('Set-Cookie').split(';')[0];
  const draft = { name: 'Personal model', brand: 'Private', model: 'P1', category: 'Computers', condition: 'Used – Good' };
  const product = await (await request('products?mode=live', { method: 'POST', session: privateSession, body: draft })).json();
  assert.equal(product.owner_org, privateUser.organisation_id);
  const listing = await (await request('listings?mode=live', { method: 'POST', session: privateSession, body: {
    product_id: product.id, source_id: 'manual', title: 'Private ask', condition: draft.condition,
    province: 'Gauteng', city: 'Springs', price: '3000'
  } })).json();
  assert.equal(listing.owner_org, privateUser.organisation_id);
  const own = await (await request('data?mode=live', { session: privateSession })).json();
  assert.equal(own.history.length, 1);
  const shared = await (await request('data?mode=live', { session: admin })).json();
  assert.equal(shared.products.length + shared.listings.length + shared.history.length, 0);
  assert.equal((await request('valuation?mode=live', { method: 'POST', session: admin, body: { product_id: product.id } })).status, 404);
  assert.equal((await request('sources/enable-all', { method: 'POST', session: privateSession })).status, 403);
  assert.equal((await request('sales?mode=live', { method: 'POST', session: privateSession, body: {
    product_id: product.id, scope: 'market', actual: '3500', sale_date: today()
  } })).status, 403);
  const repeat = await start();
  assert.equal((await request(repeat.path, repeat)).headers.get('Location'), '/?workspace=live#dashboard');
  subject = 'google-user-2';
  email = 'demo@valuefindr.test';
  const collision = await start();
  assert.equal((await request(collision.path, collision)).headers.get('Location'), '/?google=existing');
  wrongAudience = true;
  const wrong = await start();
  assert.equal((await request(wrong.path, wrong)).headers.get('Location'), '/?google=failed');
});
