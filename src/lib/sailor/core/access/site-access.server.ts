// Settings → Site access at request time: reads the level, the password and the open
// pages, and answers requests the visitor may not make. The rules are `rules.ts`.

import { building } from '$app/env';
import * as env from '$app/env/private';
import { redirect, type RequestEvent } from '@sveltejs/kit';
import { getLocale, m } from '$sailor/i18n';
import { isAdminRole, roleCan } from '../security.server';
import { SystemSettingsService, SITE_PASSWORD_KEY } from '../services/settings.server';
import { itemPath } from '../content/item-path.server';
import { scopesOf } from '../redirects/moved-paths.server';
import { buildLocalePath } from '../settings/i18n';
import { isAdminPath } from '../utils/admin-path';
import { log } from '../utils/logger';
import { missingAddressHeader } from './address';
import { createAttemptLimit } from './attempts';
import {
  createPass,
  hashPassword,
  passIsValid,
  passwordMatches,
  type SitePassword
} from './password';
import {
  escapePasswordPage,
  renderPasswordPage,
  type PasswordPageError,
  type PasswordPageOptions
} from './password-page';
import {
  decideAccess,
  isAccessLevel,
  normalizeOpenPath,
  parsePageRef,
  parseStoredAccess,
  safeNext,
  type AccessDecision,
  type AccessLevel
} from './rules';

/** Where the password is asked for and posted to. */
const ACCESS_PATH = '/sailor/api/access';
const ACCESS_KEY = 'access.site';
const COOKIE = 'sailor_access';
const PASS_DAYS = 30;
/** How long the setting is kept in memory, so another server's change shows within this. */
const CACHE_MS = 10_000;

export const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 200;

const attempts = createAttemptLimit(10, 5 * 60_000);

export interface SiteAccess {
  level: AccessLevel;
  /** As picked in the admin: addresses, and pages by id (see `parsePageRef`). */
  openPages: string[];
  /** The addresses those have now. */
  openPaths: string[];
  password: SitePassword | null;
  /** What the environment decides, and the admin therefore can't. */
  fromEnv: { level: boolean; password: boolean };
}

let cache: { access: SiteAccess; expires: number } | null = null;

/** Read the setting again next time. Keeps the last one known, for when it can't be read. */
function expireCache(): void {
  if (cache) cache.expires = 0;
}

/** `SITE_ACCESS`, or null when unset. A value it doesn't know locks the site rather than opening it. */
function envLevel(): AccessLevel | null {
  const value = env.SITE_ACCESS?.trim().toLowerCase();
  if (!value) return null;
  if (isAccessLevel(value)) return value;
  log.error(`SITE_ACCESS is "${value}", not public, unlisted or password; locking the site`);
  return 'password';
}

function envPassword(): SitePassword | null {
  return env.SITE_PASSWORD ? { kind: 'plain', value: env.SITE_PASSWORD } : null;
}

/** A picked page's address in every language; none when it's gone, which leaves it locked. */
async function pathsOf(entry: string): Promise<string[]> {
  const ref = parsePageRef(entry);
  if (!ref) return [entry];
  try {
    const paths = await Promise.all(
      scopesOf(ref.kind, ref.slug).map(async ({ locale }) => {
        const path = await itemPath(ref.kind, ref.slug, ref.itemId, locale);
        return path && locale ? buildLocalePath(path, locale) : path;
      })
    );
    return paths.filter((path) => path !== null);
  } catch (err) {
    log.warn('Could not find the address of an open page; it stays locked', { entry, error: err });
    return [];
  }
}

/** The setting as it applies now. Throws when it can't be read. */
export async function getSiteAccess(): Promise<SiteAccess> {
  if (cache && cache.expires > Date.now()) return cache.access;
  const [raw, hash] = await Promise.all([
    SystemSettingsService.getSetting(ACCESS_KEY),
    SystemSettingsService.getSetting(SITE_PASSWORD_KEY)
  ]);
  const stored = parseStoredAccess(raw);
  const fixed = envLevel();
  const fixedPassword = envPassword();
  const access: SiteAccess = {
    level: fixed ?? stored.level,
    openPages: stored.openPages,
    openPaths: (await Promise.all(stored.openPages.map(pathsOf))).flat(),
    password: fixedPassword ?? (hash ? { kind: 'hash', value: hash } : null),
    fromEnv: { level: !!fixed, password: !!fixedPassword }
  };
  cache = { access, expires: Date.now() + CACHE_MS };
  return access;
}

/** For answering visitors: when the setting can't be read, the last one known, else the environment's, else null. */
async function accessOrLastKnown(): Promise<SiteAccess | null> {
  try {
    return await getSiteAccess();
  } catch (err) {
    log.error('Could not read site access', {}, err as Error);
    if (cache) return cache.access;
    const level = envLevel();
    if (!level) return null;
    const password = envPassword();
    return {
      level,
      openPages: [],
      openPaths: [],
      password,
      fromEnv: { level: true, password: !!password }
    };
  }
}

export type SaveProblem = 'level' | 'path' | 'password_missing' | 'password_length';

/** Store what the admin set. What the environment decides is left as it is. */
export async function saveSiteAccess(input: {
  level: string;
  /** A new password, or empty to keep the current one. */
  password: string;
  /** Addresses, and pages by id. */
  openPages: string[];
}): Promise<{ problem: SaveProblem } | null> {
  expireCache();
  const current = await getSiteAccess();
  const level = current.fromEnv.level ? current.level : input.level;
  if (!isAccessLevel(level)) return { problem: 'level' };

  const openPages = input.openPages.map((entry) =>
    parsePageRef(entry) ? entry : normalizeOpenPath(entry)
  );
  if (openPages.some((path) => path === null)) return { problem: 'path' };

  const password = current.fromEnv.password ? '' : input.password;
  if (password && (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH))
    return { problem: 'password_length' };
  if (level === 'password' && !password && !current.password)
    return { problem: 'password_missing' };

  // The password first, so the site is never locked without one
  if (password) {
    await SystemSettingsService.setSetting(
      SITE_PASSWORD_KEY,
      await hashPassword(password),
      'access',
      'Password for the public site, hashed'
    );
  }
  // An environment level isn't copied in: it goes when the variable does
  const storedLevel = current.fromEnv.level
    ? parseStoredAccess(await SystemSettingsService.getSetting(ACCESS_KEY)).level
    : level;
  await SystemSettingsService.setSetting(
    ACCESS_KEY,
    { level: storedLevel, openPages: [...new Set(openPages)] },
    'access',
    'Who can see the public site, and the pages open to everyone'
  );
  expireCache();
  return null;
}

const PRIVATE_HEADERS = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex, nofollow, noarchive'
};

/** A site's own password page: the HTML to send, given values already escaped for it. */
export type PasswordPage = (
  options: PasswordPageOptions,
  event: RequestEvent
) => string | Promise<string>;

type AskPassword = (next: string, errorCode?: PasswordPageError) => Promise<Response>;

/** Answers with the site's own page, or the built-in one when it has none or it fails. */
function passwordAsker(event: RequestEvent, custom?: PasswordPage): AskPassword {
  return async (next, errorCode) => {
    const options = passwordPageOptions(next, errorCode);
    let html: string | null = null;
    try {
      html = (await custom?.(options, event)) || null;
    } catch (err) {
      log.error('passwordPage threw; showing the built-in page', {}, err as Error);
    }
    return new Response(html ?? renderPasswordPage(options), {
      status: errorCode === 'too_many' ? 429 : 401,
      headers: { ...PRIVATE_HEADERS, 'content-type': 'text/html; charset=utf-8' }
    });
  };
}

const ERROR_TEXT: Record<PasswordPageError, () => string> = {
  wrong: m.site_locked_wrong,
  too_many: m.site_locked_too_many
};

function passwordPageOptions(next: string, errorCode?: PasswordPageError): PasswordPageOptions {
  return escapePasswordPage({
    lang: getLocale(),
    action: ACCESS_PATH,
    next,
    error: errorCode && ERROR_TEXT[errorCode](),
    errorCode,
    text: {
      title: m.site_locked_title(),
      description: m.site_locked_description(),
      label: m.auth_field_password(),
      button: m.site_locked_button()
    }
  });
}

function clientAddress(event: RequestEvent): string {
  try {
    return event.getClientAddress();
  } catch {
    return 'unknown';
  }
}

/** The header that would tell visitors apart, when they now share one limit on tries (see `address.ts`). */
export function addressHeaderFor(event: RequestEvent): string | null {
  return missingAddressHeader(clientAddress(event), event.request.headers);
}

let warnedOfProxy = false;

/** Names no header: these come from anyone, and the wrong one would let visitors fake their address. */
function warnOfProxy(event: RequestEvent): void {
  if (warnedOfProxy || !addressHeaderFor(event)) return;
  warnedOfProxy = true;
  log.warn(
    "Visitors may share one limit on password tries: the server seems to see a proxy's address, not theirs. Settings → Site access shows how to set ADDRESS_HEADER."
  );
}

function hasPass(event: RequestEvent, { password }: SiteAccess): boolean {
  return (
    !!password && passIsValid(event.cookies.get(COOKIE), password, env.BETTER_AUTH_SECRET ?? '')
  );
}

/** The password page's own address: asks for the password, or checks one and sends the visitor on. */
async function answerPassword(
  event: RequestEvent,
  access: SiteAccess,
  ask: AskPassword
): Promise<Response> {
  const { request, url, cookies } = event;
  if (request.method !== 'POST') {
    const next = safeNext(url.searchParams.get('next'), url.origin);
    const through =
      access.level !== 'password' || isAdminRole(event.locals.user?.role) || hasPass(event, access);
    if (through) redirect(303, next);
    return ask(next);
  }

  const form = await request.formData().catch(() => new FormData());
  const next = safeNext(String(form.get('next') ?? ''), url.origin);
  if (access.level !== 'password') redirect(303, next);

  warnOfProxy(event);
  const address = clientAddress(event);
  if (!attempts.take(address)) return ask(next, 'too_many');
  const input = String(form.get('password') ?? '');
  const matches =
    !!access.password &&
    input.length <= MAX_PASSWORD_LENGTH &&
    (await passwordMatches(input, access.password));
  if (!matches) return ask(next, 'wrong');

  attempts.clear(address);
  const expires = Date.now() + PASS_DAYS * 86_400_000;
  cookies.set(COOKIE, createPass(access.password!, env.BETTER_AUTH_SECRET ?? '', expires), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    maxAge: PASS_DAYS * 86_400
  });
  redirect(303, next);
}

/**
 * Hold a request up against Settings → Site access: a response when it stops here,
 * else what to stamp on the site's own response (see `stampAccess`). Needs
 * `locals.user`, and the locale set for the page's texts.
 */
export async function guardSite(
  event: RequestEvent,
  customPage?: PasswordPage
): Promise<Response | AccessDecision> {
  // Prerendering has no visitor, and may have no database
  if (building) return { allowed: true, noindex: false, uncached: false };

  const { url, request } = event;
  // `?/remote` posts a form to a remote function through any page's address
  const remote = event.isRemoteRequest || url.searchParams.has('/remote');
  const access = await accessOrLastKnown();
  if (!access) {
    // Not knowing whether the site is locked, keep it closed, but never the admin
    if (event.isSubRequest || (!remote && isAdminPath(url.pathname))) {
      return { allowed: true, noindex: true, uncached: true };
    }
    return new Response('Service unavailable', {
      status: 503,
      headers: { ...PRIVATE_HEADERS, 'retry-after': '30' }
    });
  }
  const ask = passwordAsker(event, customPage);
  if (!remote && url.pathname === ACCESS_PATH) return answerPassword(event, access, ask);

  const role = event.locals.user?.role;
  const decision = decideAccess(access, {
    pathname: url.pathname,
    remote,
    internal: event.isSubRequest,
    admin: isAdminRole(role),
    reader: roleCan(role, 'read', 'content'),
    unlocked: access.level === 'password' && hasPass(event, access)
  });
  if (decision.allowed) return decision;

  if (remote) {
    // The shape SvelteKit's client reads a remote function's error from
    return Response.json(
      { type: 'error', error: { message: m.site_locked_title() } },
      { status: 401, headers: PRIVATE_HEADERS }
    );
  }
  const next = url.pathname + url.search;
  // A client-side navigation: no route answers there, so the browser loads it in full
  if (event.isDataRequest) redirect(307, `${ACCESS_PATH}?next=${encodeURIComponent(next)}`);
  if (request.method === 'GET' && request.headers.get('accept')?.includes('text/html')) {
    return ask(next);
  }
  return new Response(request.method === 'HEAD' ? null : m.site_locked_title(), {
    status: 401,
    headers: { ...PRIVATE_HEADERS, 'content-type': 'text/plain; charset=utf-8' }
  });
}

/** Mark the site's response with what `guardSite` decided. */
export function stampAccess(response: Response, decision: AccessDecision): Response {
  if (!decision.noindex && !decision.uncached) return response;
  // A copy: a response passed on from `fetch` has headers that can't be set
  const stamped = new Response(response.body, response);
  if (decision.noindex) stamped.headers.set('x-robots-tag', PRIVATE_HEADERS['x-robots-tag']);
  if (decision.uncached) stamped.headers.set('cache-control', PRIVATE_HEADERS['cache-control']);
  return stamped;
}
