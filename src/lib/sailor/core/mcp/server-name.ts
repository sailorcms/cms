import { slugify } from '../utils/common';

const MAX_LENGTH = 32;

/**
 * What to call the site's MCP server in a client's settings, from the site's name:
 * letters, digits and hyphens, so sites don't clash and it's safe in a command.
 */
export function mcpServerName(siteName: string | null | undefined): string {
  const name = slugify(siteName ?? '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_LENGTH)
    .replace(/^-+|-+$/g, '');
  return name || 'sailor';
}
