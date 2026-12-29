// The site password: how it's stored and checked, and the signed pass a visitor
// carries after giving it.

import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/** The password to check against: hashed when set in the admin, plain from the environment. */
export type SitePassword = { kind: 'hash' | 'plain'; value: string };

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  );
}

function sameText(a: string, b: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${(await derive(password, salt)).toString('hex')}`;
}

export async function passwordMatches(input: string, password: SitePassword): Promise<boolean> {
  if (!input) return false;
  if (password.kind === 'plain') {
    return sameText(input.normalize('NFKC'), password.value.normalize('NFKC'));
  }
  const [scheme, salt, hash] = password.value.split(':');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  return sameText((await derive(input, salt)).toString('hex'), hash);
}

/** Signed with the password itself, so a new password ends every pass given for the old one. */
function sign(expires: string, password: SitePassword, secret: string): string {
  return createHmac('sha256', `${secret}\u0000${password.value}`).update(expires).digest('hex');
}

export function createPass(password: SitePassword, secret: string, expires: number): string {
  return `${expires}.${sign(String(expires), password, secret)}`;
}

export function passIsValid(
  pass: string | undefined,
  password: SitePassword,
  secret: string,
  now = Date.now()
): boolean {
  const [expires, signature] = (pass ?? '').split('.');
  if (!signature || !(Number(expires) > now)) return false;
  return sameText(signature, sign(expires, password, secret));
}
