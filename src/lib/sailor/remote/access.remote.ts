import { query } from '$app/server';
import { error } from '@sveltejs/kit';
import { can } from 'sailorcms/core/security.server';
import { isOpenPath } from 'sailorcms/core/access/rules';
import { listSitePages, type SitePage } from 'sailorcms/core/access/site-pages.server';

const LIMIT = 10;

/**
 * Published pages whose title or address holds `search`, for the open pages picker.
 * Leaves out those `open` already covers, by id or by address.
 */
export const findSitePages = query(
  'unchecked',
  async (input: { search: string; open: string[] }): Promise<SitePage[]> => {
    if (!can('update', 'settings')) error(403, 'You may not change site access');
    const term = String(input.search ?? '')
      .trim()
      .toLowerCase();
    const open = Array.isArray(input.open) ? input.open.map(String) : [];
    return (await listSitePages())
      .filter(
        ({ id, title, paths }) =>
          !open.includes(id) &&
          !paths.every((path) => isOpenPath(path, open)) &&
          (title?.toLowerCase().includes(term) || paths.some((path) => path.includes(term)))
      )
      .slice(0, LIMIT);
  }
);
