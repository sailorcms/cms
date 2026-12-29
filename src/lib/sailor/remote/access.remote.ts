import { query } from '$app/server';
import { error } from '@sveltejs/kit';
import { can } from 'sailorcms/core/security.server';
import { listSitePages, type SitePage } from 'sailorcms/core/access/site-pages.server';

const LIMIT = 10;

/** Published pages whose title or address holds `search`, for the open pages picker. */
export const findSitePages = query('unchecked', async (search: string): Promise<SitePage[]> => {
  if (!can('update', 'settings')) error(403, 'You may not change site access');
  const term = String(search ?? '')
    .trim()
    .toLowerCase();
  return (await listSitePages())
    .filter(
      ({ title, paths }) =>
        title?.toLowerCase().includes(term) || paths.some((path) => path.includes(term))
    )
    .slice(0, LIMIT);
});
