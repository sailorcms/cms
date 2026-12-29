import { describe, expect, it } from 'vitest';
import { missingAddressHeader } from '../src/lib/sailor/core/access/address';
import { createAttemptLimit } from '../src/lib/sailor/core/access/attempts';
import {
  createPass,
  hashPassword,
  passIsValid,
  passwordMatches
} from '../src/lib/sailor/core/access/password';
import {
  escapePasswordPage,
  renderPasswordPage
} from '../src/lib/sailor/core/access/password-page';
import {
  decideAccess,
  isOpenPath,
  normalizeOpenPath,
  parsePageRef,
  parseStoredAccess,
  safeNext,
  type AccessLevel,
  type AccessRequest
} from '../src/lib/sailor/core/access/rules';

describe('open pages', () => {
  it('stores one form of an address', () => {
    expect(normalizeOpenPath(' /privacy/ ')).toBe('/privacy');
    expect(normalizeOpenPath('https://example.com/privacy?x=1')).toBe('/privacy');
    expect(normalizeOpenPath('/campaign/*')).toBe('/campaign/*');
    expect(normalizeOpenPath('/')).toBe('/');
  });

  it('refuses what would open everything, or is no address', () => {
    for (const input of ['/*', '//*', '*', '', '/a/*/b', '/a*']) {
      expect(normalizeOpenPath(input), input).toBeNull();
    }
  });

  it('opens the page itself, or all under it with /*', () => {
    expect(isOpenPath('/', ['/'])).toBe(true);
    expect(isOpenPath('/about', ['/'])).toBe(false);
    expect(isOpenPath('/privacy/', ['/privacy'])).toBe(true);
    expect(isOpenPath('/privacy/more', ['/privacy'])).toBe(false);
    expect(isOpenPath('/campaign', ['/campaign/*'])).toBe(true);
    expect(isOpenPath('/campaign/a/b', ['/campaign/*'])).toBe(true);
    expect(isOpenPath('/campaigns', ['/campaign/*'])).toBe(false);
    expect(isOpenPath('/%C3%A6rlig', ['/ærlig'])).toBe(true);
  });
});

describe('the stored setting', () => {
  it('is public until set, and locked when it makes no sense', () => {
    expect(parseStoredAccess(null).level).toBe('public');
    expect(parseStoredAccess('{"level":"unlisted","openPages":["/a"]}')).toEqual({
      level: 'unlisted',
      openPages: ['/a']
    });
    for (const raw of ['{"level":', '{}', 'null', '{"level":"open"}']) {
      expect(parseStoredAccess(raw).level, raw).toBe('password');
    }
  });

  it('tells picked pages from addresses', () => {
    expect(parsePageRef('collection:pages:a1-b2')).toEqual({
      kind: 'collection',
      slug: 'pages',
      itemId: 'a1-b2'
    });
    expect(parsePageRef('/collection:pages:a1')).toBeNull();
  });
});

describe('decideAccess', () => {
  const decide = (level: AccessLevel, request: Partial<AccessRequest> = {}) =>
    decideAccess(
      { level, openPaths: ['/open'] },
      {
        pathname: '/page',
        remote: false,
        internal: false,
        admin: false,
        reader: false,
        unlocked: false,
        ...request
      }
    );

  it('lets everyone in when public, and asks for no listing when unlisted', () => {
    expect(decide('public')).toEqual({ allowed: true, noindex: false, uncached: false });
    expect(decide('unlisted')).toEqual({ allowed: true, noindex: true, uncached: false });
  });

  it('locks with a password, except for those who have it and admin roles', () => {
    expect(decide('password').allowed).toBe(false);
    expect(decide('password', { reader: true }).allowed).toBe(false);
    for (const request of [{ unlocked: true }, { admin: true }]) {
      expect(decide('password', request)).toEqual({
        allowed: true,
        noindex: true,
        uncached: true
      });
    }
  });

  it('opens open pages, but keeps them out of search engines', () => {
    expect(decide('password', { pathname: '/open' })).toEqual({
      allowed: true,
      noindex: true,
      uncached: false
    });
    expect(decide('password', { pathname: '/open-x' }).allowed).toBe(false);
  });

  it('leaves the admin and the server itself alone', () => {
    for (const request of [{ pathname: '/sailor/auth/login' }, { internal: true }]) {
      expect(decide('password', request)).toEqual({
        allowed: true,
        noindex: false,
        uncached: false
      });
    }
  });

  it("never trusts a remote call's path", () => {
    for (const pathname of ['/open', '/sailor', '/sailor/auth/login']) {
      expect(decide('password', { pathname, remote: true }).allowed, pathname).toBe(false);
    }
    expect(decide('password', { remote: true, reader: true }).allowed).toBe(true);
    expect(decide('password', { remote: true, unlocked: true }).allowed).toBe(true);
  });
});

describe('safeNext', () => {
  it('stays on the site', () => {
    const origin = 'https://example.com';
    expect(safeNext('/a?b=1', origin)).toBe('/a?b=1');
    for (const next of [
      'https://evil.com/x',
      '//evil.com',
      '/\\evil.com',
      'javascript:x',
      '',
      null
    ])
      expect(safeNext(next, origin), String(next)).toBe('/');
    expect(safeNext('/.//evil.com', origin)).toBe('/evil.com');
  });
});

describe('the password', () => {
  it('matches hashed and plain', async () => {
    const hash = { kind: 'hash', value: await hashPassword('fjord42') } as const;
    expect(hash.value).not.toContain('fjord42');
    expect(await passwordMatches('fjord42', hash)).toBe(true);
    expect(await passwordMatches('fjord43', hash)).toBe(false);
    expect(await passwordMatches('fjord42', { kind: 'plain', value: 'fjord42' })).toBe(true);
    expect(await passwordMatches('', { kind: 'plain', value: '' })).toBe(false);
  });

  it('gives a pass that ends with time, or with the password', () => {
    const password = { kind: 'plain', value: 'fjord42' } as const;
    const pass = createPass(password, 'secret', 2000);
    expect(passIsValid(pass, password, 'secret', 1000)).toBe(true);
    expect(passIsValid(pass, password, 'secret', 3000)).toBe(false);
    expect(passIsValid(pass, { ...password, value: 'new' }, 'secret', 1000)).toBe(false);
    expect(passIsValid(pass.replace('2000', '9000'), password, 'secret', 1000)).toBe(false);
    expect(passIsValid(undefined, password, 'secret', 1000)).toBe(false);
    expect(passIsValid('x.y', password, 'secret', 1000)).toBe(false);
  });

  it('limits tries', () => {
    const limit = createAttemptLimit(2, 1000);
    expect([limit.take('a', 0), limit.take('a', 1), limit.take('a', 2)]).toEqual([
      true,
      true,
      false
    ]);
    expect(limit.take('b', 2)).toBe(true);
    expect(limit.take('a', 1001)).toBe(true);
  });
});

describe('missingAddressHeader', () => {
  const missing = (address: string, headers: Record<string, string> = {}) =>
    missingAddressHeader(address, new Headers(headers));

  it("tells a proxy's address from the visitor's", () => {
    const headers = { 'x-forwarded-for': '1.2.3.4, 203.0.113.7' };
    for (const address of ['172.18.0.2', '::ffff:10.0.1.5', 'fd00::2']) {
      expect(missing(address, headers), address).toBe('x-forwarded-for');
    }
  });

  it("asks for Cloudflare's header behind Cloudflare, whatever is set now", () => {
    const headers = { 'x-forwarded-for': '172.68.1.1', 'cf-connecting-ip': '203.0.113.7' };
    expect(missing('172.18.0.2', headers)).toBe('cf-connecting-ip');
    expect(missing('172.68.1.1', headers)).toBe('cf-connecting-ip');
    expect(missing('203.0.113.7', headers)).toBeNull();
  });

  it('is quiet when the visitor is known, or there is no proxy', () => {
    expect(missing('203.0.113.7', { 'x-forwarded-for': '1.2.3.4, 203.0.113.7' })).toBeNull();
    expect(missing('192.168.1.20', { 'x-forwarded-for': '192.168.1.20' })).toBeNull();
    expect(missing('198.51.100.9', { 'x-forwarded-for': '203.0.113.7' })).toBeNull();
    expect(missing('127.0.0.1')).toBeNull();
  });
});

describe('the password page', () => {
  it('gets values that are safe in HTML', () => {
    const options = escapePasswordPage({
      lang: 'en',
      action: '/x',
      next: `/"'><script>alert(1)</script>?a=1&b=2`,
      text: { title: 'T', description: 'D', label: 'L', button: 'B' }
    });
    expect(options.next).not.toMatch(/[<>"']/);
    expect(options.error).toBeUndefined();
    expect(options.errorCode).toBeUndefined();
    expect(escapePasswordPage({ ...options, error: "isn't", errorCode: 'wrong' })).toMatchObject({
      error: 'isn&#39;t',
      errorCode: 'wrong'
    });
    // Escaped once, not twice
    expect(renderPasswordPage(options)).toContain('a=1&#38;b=2');
  });
});
