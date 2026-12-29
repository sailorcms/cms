import { error, fail } from '@sveltejs/kit';
import { can } from 'sailorcms/core/security.server';
import {
  addressHeaderFor,
  getSiteAccess,
  MIN_PASSWORD_LENGTH,
  saveSiteAccess,
  type SaveProblem
} from 'sailorcms/core/access/site-access.server';
import { listSitePages } from 'sailorcms/core/access/site-pages.server';
import { log } from 'sailorcms/core/utils/logger';
import { m } from '$sailor/i18n';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  if (!can('read', 'settings')) error(403, 'Access denied');

  const access = await getSiteAccess();
  // Only to name the listed pages, so not worth failing the page over
  const pages = access.openPages.length ? await listSitePages().catch(() => []) : [];

  return {
    level: access.level,
    openPages: access.openPages,
    pages: pages.filter(
      ({ id, paths }) =>
        access.openPages.includes(id) || paths.some((path) => access.openPages.includes(path))
    ),
    // Never the password itself, only whether there is one
    hasPassword: !!access.password,
    fromEnv: access.fromEnv,
    // From the admin's own request, which came the same way as the visitors'
    addressHeader: addressHeaderFor(event),
    canUpdate: can('update', 'settings')
  };
};

const PROBLEMS: Record<SaveProblem, () => string> = {
  level: m.settings_access_save_failed,
  path: m.settings_access_problem_path,
  password_missing: m.settings_access_problem_password_missing,
  password_length: () => m.settings_access_problem_password_length({ min: MIN_PASSWORD_LENGTH })
};

export const actions: Actions = {
  save: async ({ request }) => {
    if (!can('update', 'settings')) {
      return fail(403, { error: 'You do not have permission to update settings' });
    }
    const form = await request.formData();
    try {
      const result = await saveSiteAccess({
        level: String(form.get('level') ?? ''),
        password: String(form.get('password') ?? ''),
        openPages: form.getAll('openPage').map(String)
      });
      if (result) return fail(400, { error: PROBLEMS[result.problem]() });
      return { success: true };
    } catch (err) {
      log.error('Could not save site access', {}, err as Error);
      return fail(500, { error: m.settings_access_save_failed() });
    }
  }
};
