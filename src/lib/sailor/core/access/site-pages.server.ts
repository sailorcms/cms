// The site's pages by title and address, for picking and naming open pages.

import { itemPaths } from '../content/item-path.server';
import { allScopes } from '../redirects/moved-paths.server';
import { buildLocalePath } from '../settings/i18n';

export interface SitePage {
  /** `kind:slug:itemId`, as an open page is stored (see `parsePageRef`). */
  id: string;
  title: string | null;
  /** One address per language it's published in. */
  paths: string[];
}

/** Every published item with a URL, its translations together. */
export async function listSitePages(): Promise<SitePage[]> {
  const pages = new Map<string, SitePage>();
  for (const { kind, slug, locale } of allScopes()) {
    for (const [itemId, listed] of await itemPaths(kind, slug, locale)) {
      if (!listed.published) continue;
      const id = `${kind}:${slug}:${itemId}`;
      const page = pages.get(id) ?? { id, title: listed.title, paths: [] };
      page.paths.push(locale ? buildLocalePath(listed.path, locale) : listed.path);
      pages.set(id, page);
    }
  }
  return [...pages.values()];
}
