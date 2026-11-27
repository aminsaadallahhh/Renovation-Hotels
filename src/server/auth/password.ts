import 'server-only';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

// Same format as the desktop app (scrypt$N$r$p$salt$key): existing accounts keep their passwords.
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number, opts: crypto.ScryptOptions) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, N, r, p, salt, key] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const got = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
  return got.length === expected.length && crypto.timingSafeEqual(expected, got);
}

/** « 06 12-34.56 78 » and « 0612345678 » are the same account. */
export const normalizePhone = (phone: unknown) => String(phone || '').replace(/[\s.\-()]/g, '');
export const validPhone = (phone: string) => /^\+?\d{6,15}$/.test(phone);
export const validPassword = (pw: unknown): pw is string => typeof pw === 'string' && pw.length >= 6 && pw.length <= 200;
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
