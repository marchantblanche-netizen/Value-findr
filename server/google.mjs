import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { cookie, emailOf, newSession } from './auth.mjs';
import { now } from './domain.mjs';
import { audit, insert } from './store.mjs';

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const jwksUrl = 'https://www.googleapis.com/oauth2/v3/certs';
const callbackPath = '/api/auth/google/callback';
const random = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');
const format = /^[A-Za-z0-9_-]{43}$/;
const lifetime = 600;

export function createGoogleAuth(db, env, transport = fetch) {
  const { GOOGLE_CLIENT_ID: client, GOOGLE_CLIENT_SECRET: secret, APP_ORIGIN: site } = env;
  if (!client && !secret) return null;
  const origin = site && URL.parse(site);
  if (!client || !secret || !origin || origin.username || origin.password || origin.href !== origin.origin + '/' ||
      (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)))) {
    throw new Error('Google sign-up requires a client ID, client secret and valid APP_ORIGIN.');
  }
  const secure = origin.protocol === 'https:';
  if (secure && env.SECURE_COOKIES !== '1') throw new Error('Enable SECURE_COOKIES for Google sign-up on HTTPS.');
  const redirect = origin.origin + callbackPath;
  const attemptCookie = value => 'vf_google=' + value + '; Path=' + callbackPath + '; HttpOnly; SameSite=Lax; Max-Age=' +
    (value ? lifetime : 0) + (secure ? '; Secure' : '');
  let keys = [];
  let keysExpire = 0;
  let keyRefresh;
  const fetchGoogle = async (url, options = {}) => {
    const response = await transport(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error('Google authentication endpoint unavailable.');
    return response;
  };
  async function signingKey(kid) {
    if (Date.now() >= keysExpire || !keys.some(key => key.kid === kid)) {
      keyRefresh ??= (async () => {
        const response = await fetchGoogle(jwksUrl);
        const result = await response.json();
        if (!Array.isArray(result.keys)) throw new Error('Google signing keys missing.');
        keys = result.keys;
        const seconds = /max-age=(\d+)/i.exec(response.headers.get('Cache-Control') ?? '')?.[1] ?? 300;
        keysExpire = Date.now() + 1000 * Math.min(Number(seconds), 3600);
      })().finally(() => { keyRefresh = null; });
      await keyRefresh;
    }
    return keys.find(key => key.kid === kid && key.kty === 'RSA' && (!key.alg || key.alg === 'RS256') && (!key.use || key.use === 'sig'));
  }
  async function claimsFromToken(idToken, nonce) {
    if (typeof idToken !== 'string' || idToken.length > 12000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)) throw new Error('Invalid ID token.');
    const [headerText, claimsText, signature] = idToken.split('.');
    const decode = value => JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    const header = decode(headerText);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Invalid ID token algorithm.');
    const key = await signingKey(header.kid);
    if (!key || !verify('RSA-SHA256', Buffer.from(headerText + '.' + claimsText), createPublicKey({ key, format: 'jwk' }), Buffer.from(signature, 'base64url'))) {
      throw new Error('Invalid ID token signature.');
    }
    const claims = decode(claimsText);
    const seconds = Math.floor(Date.now() / 1000);
    if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) ||
        claims.aud !== client || (claims.azp && claims.azp !== client) || !Number.isFinite(claims.exp) || claims.exp <= seconds ||
        !Number.isFinite(claims.iat) || claims.iat > seconds + 90 || claims.iat < seconds - lifetime - 90 || claims.nonce !== nonce ||
        typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 || claims.email_verified !== true) {
      throw new Error('Google could not verify this identity.');
    }
    return { subject: claims.sub, email: emailOf(claims.email) };
  }
  const forward = (res, location, cookies) => {
    if (cookies) res.setHeader('Set-Cookie', cookies);
    return { redirect: location };
  };
  return {
    async start(res) {
      const state = random(), verifier = random(), nonce = random();
      await db.transaction(async tx => {
        await tx.run('DELETE FROM google_attempts WHERE expires_at <= ?', now());
        await insert(tx, 'google_attempts', { state_hash: digest(state), verifier, nonce,
          expires_at: new Date(Date.now() + lifetime * 1000).toISOString() });
      });
      const url = new URL(authUrl);
      url.search = new URLSearchParams({ client_id: client, redirect_uri: redirect, response_type: 'code', scope: 'openid email',
        state, nonce, code_challenge: digest(verifier), code_challenge_method: 'S256', prompt: 'select_account' });
      return forward(res, url.href, attemptCookie(state));
    },
    async callback(req, res, params) {
      const fallback = reason => forward(res, '/?google=' + reason, attemptCookie(''));
      const state = params.get('state') ?? '';
      const fromCookie = /(?:^|;\s*)vf_google=([\w-]+)(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
      if (!format.test(state) || state !== fromCookie) return fallback('expired');
      const attempt = await db.transaction(async tx => {
        const row = await tx.get('SELECT * FROM google_attempts WHERE state_hash = ? AND expires_at > ?', digest(state), now());
        if (row) await tx.run('DELETE FROM google_attempts WHERE state_hash = ?', row.state_hash);
        return row;
      });
      if (!attempt) return fallback('expired');
      if (params.get('error') === 'access_denied') return fallback('cancelled');
      const code = params.get('code');
      if (!code || code.length > 2048) return fallback('failed');
      let account;
      try {
        const response = await fetchGoogle(tokenUrl, { method: 'POST', body: new URLSearchParams({ code, client_id: client,
          client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: attempt.verifier }) });
        account = await claimsFromToken((await response.json()).id_token, attempt.nonce);
      } catch {
        return fallback('failed');
      }
      const identity = await db.transaction(async tx => {
        const linked = await tx.get('SELECT user_id FROM google_identities WHERE subject = ?', account.subject);
        if (linked) return newSession(tx, linked.user_id);
        // A verified Google email is never used to link to a pre-existing account.
        if (await tx.get('SELECT id FROM users WHERE email = ?', account.email)) return null;
        const organisation_id = randomUUID(), branch_id = randomUUID(), id = randomUUID();
        await insert(tx, 'organisations', { id: organisation_id, name: 'My workspace' });
        await insert(tx, 'branches', { id: branch_id, organisation_id, name: 'My workspace',
          reference: 'Personal workspace', province: '', city: '' });
        await insert(tx, 'users', { id, branch_id, email: account.email, password_hash: '', role: 'admin' });
        await insert(tx, 'google_identities', { subject: account.subject, user_id: id });
        await audit(tx, { id, branch_id }, 'google_account.created', id);
        return newSession(tx, id);
      });
      return identity ? forward(res, '/?workspace=live#dashboard', [attemptCookie(''), cookie(identity.value, env.SECURE_COOKIES === '1')]) :
        fallback('existing');
    }
  };
}
