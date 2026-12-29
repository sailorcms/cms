// Who gets to see the public site: the rules behind Settings → Site access. Pure,
// so they can be tested; reading the setting and answering requests is
// `site-access.server.ts`.

import { normalizePath } from '../redirects/paths';
import { isAdminPath } from '../utils/admin-path';

/**
 * `public`: everyone, search engines included. `unlisted`: everyone, but search
 * engines are asked to stay away. `password`: only with the site's password.
 */
export const ACCESS_LEVELS = ['public', 'unlisted', 'password'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export function isAccessLevel(value: unknown): value is AccessLevel {
  return ACCESS_LEVELS.includes(value as AccessLevel);
}

/**
 * An open page as stored: `/path` for one page, `/path/*` for it and everything
 * under it. Null when it's neither, and for `/*`, which would open the whole site.
 */
export function normalizeOpenPath(input: string): string | null {
  const trimmed = input.trim();
  const under = /\/\*$/.test(trimmed);
  const path = normalizePath(under ? trimmed.slice(0, -2) : trimmed);
  if (!path || path.includes('*') || (under && path === '/')) return null;
  return under ? `${path}/*` : path;
}

export function isOpenPath(pathname: string, openPaths: readonly string[]): boolean {
  const path = normalizePath(pathname);
  if (!path) return false;
  return openPaths.some((open) => {
    if (!open.endsWith('/*')) return path === open;
    const root = open.slice(0, -2);
    return path === root || path.startsWith(`${root}/`);
  });
}

/** An open page picked in the admin, as `collection:pages:<id>`, so a new slug doesn't lock it. */
const PAGE_REF = /^(collection|global):([\w-]+):([\w-]+)$/;

export function parsePageRef(
  value: string
): { kind: 'collection' | 'global'; slug: string; itemId: string } | null {
  const match = PAGE_REF.exec(value);
  return match && { kind: match[1] as 'collection' | 'global', slug: match[2], itemId: match[3] };
}

/**
 * The setting as stored. Never set means public; one that's there but makes no
 * sense locks the site, since it was set for a reason.
 */
export function parseStoredAccess(raw: string | null): { level: AccessLevel; openPages: string[] } {
  if (!raw) return { level: 'public', openPages: [] };
  try {
    const stored = JSON.parse(raw) as { level?: unknown; openPages?: unknown } | null;
    return {
      level: isAccessLevel(stored?.level) ? stored.level : 'password',
      openPages: Array.isArray(stored?.openPages) ? stored.openPages.map(String) : []
    };
  } catch {
    return { level: 'password', openPages: [] };
  }
}

export interface AccessRequest {
  pathname: string;
  /**
   * A remote function call, or a form post to one. The path of these is the
   * browser's word, so it must never open anything.
   */
  remote: boolean;
  /** The server fetching from itself while it renders a page already let through. */
  internal: boolean;
  /** Has an admin role, so sees the site as it is. */
  admin: boolean;
  /** Signed in and may read content in the admin, whose pages call remote functions. */
  reader: boolean;
  /** Gave the password. */
  unlocked: boolean;
}

export interface AccessDecision {
  allowed: boolean;
  /** Ask search engines not to list the response. */
  noindex: boolean;
  /** The response is only for this visitor, so nothing in between may keep it. */
  uncached: boolean;
}

export function decideAccess(
  { level, openPaths }: { level: AccessLevel; openPaths: readonly string[] },
  request: AccessRequest
): AccessDecision {
  const open = { allowed: true, noindex: false, uncached: false };
  if (level === 'public' || request.internal) return open;
  // The admin has its own sign-in
  if (!request.remote && isAdminPath(request.pathname)) return open;
  const listedAsOpen = !request.remote && isOpenPath(request.pathname, openPaths);
  if (level === 'unlisted' || listedAsOpen) {
    return { allowed: true, noindex: true, uncached: false };
  }
  const allowed = request.admin || request.unlocked || (request.remote && request.reader);
  return { allowed, noindex: true, uncached: true };
}

/** Where to go after the password: a path on this site, whatever `next` says. */
export function safeNext(next: string | null | undefined, origin: string): string {
  if (!next) return '/';
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin) return '/';
    // `//host` in a Location header would leave the site
    return url.pathname.replace(/^\/+/, '/') + url.search;
  } catch {
    return '/';
  }
}
