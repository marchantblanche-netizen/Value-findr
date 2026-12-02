import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { choice, clean, fail, now } from './domain.mjs';
import { audit, insert } from './store.mjs';

const derive = promisify(scrypt);
export const roles = ['admin', 'editor', 'viewer'];
export const emailOf = input => {
  const email = clean(input, 'Email', { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid email address.');
  return email;
};
const passwordOf = password => {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) fail('Password must be 12–128 characters.');
  return password;
};
const passwordHash = async password => {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
};
const tokenHash = token => createHash('sha256').update(token).digest('hex');
const identity = 'SELECT u.id, u.email, u.role, b.id AS branch_id, b.name AS branch_name, b.reference, b.organisation_id, b.province, b.city FROM users u JOIN branches b ON u.branch_id = b.id';
const token = req => /(?:^|;\s*)vf_session=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
const sessionAge = 8 * 60 * 60;
export const cookie = (value, secure) => 'vf_session=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
  (value ? sessionAge : 0) + (secure ? '; Secure' : '');
export async function currentUser(db, req) {
  const value = token(req);
  if (!value) return null;
  return db.read(tx => tx.get(identity + ' JOIN sessions s ON s.user_id = u.id WHERE s.id = ? AND s.expires_at > ?', tokenHash(value), now()));
}

export async function createUser(tx, data, branch, actor) {
  const email = emailOf(data.email);
  if (await tx.get('SELECT id FROM users WHERE email = ?', email)) fail('This email is already registered.', 409);
  const row = { id: randomUUID(), email, role: choice(data.role, roles, 'role'), branch_id: branch,
    password_hash: await passwordHash(passwordOf(data.password)) };
  await insert(tx, 'users', row);
  await audit(tx, actor, 'user.created', row.id);
  return { id: row.id, email, role: row.role };
}

export async function signIn(db, data) {
  const email = emailOf(data.email);
  const password = passwordOf(data.password);
  const account = await db.read(tx => tx.get('SELECT id, password_hash FROM users WHERE email = ?', email));
  const [salt, hash] = account?.password_hash ? account.password_hash.split(':') : ['dummy', '00'.repeat(64)];
  if (!timingSafeEqual(await derive(password, salt, 64), Buffer.from(hash, 'hex')) || !account) fail('Email or password is incorrect.', 401);
  return db.transaction(tx => newSession(tx, account.id));
}

export async function newSession(tx, userId) {
  const value = randomBytes(32).toString('hex');
  await tx.run('DELETE FROM sessions WHERE expires_at <= ?', now());
  await insert(tx, 'sessions', { id: tokenHash(value), user_id: userId,
    expires_at: new Date(Date.now() + sessionAge * 1000).toISOString() });
  return { value, user: await tx.get(identity + ' WHERE u.id = ?', userId) };
}

export async function signOut(db, req) {
  const value = token(req);
  if (value) await db.transaction(tx => tx.run('DELETE FROM sessions WHERE id = ?', tokenHash(value)));
}
