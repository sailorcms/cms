import { error } from '@sveltejs/kit';
import { can } from 'sailorcms/core/security.server';
import type { PageServerLoad } from './$types';
import type { CollectionDefinition } from '$sailor/generated/types';
import { fieldConfigurations } from '$sailor/generated/fields';

export const load: PageServerLoad = async () => {
  if (!can('read', 'settings')) error(403, 'Access denied');

  // Map collections from field configurations to the format expected by the frontend
  const availableCollections = Object.entries(fieldConfigurations.collections).map(
    ([slug, config]) => ({
      slug,
      name: config.name.plural,
      description: config.description
    })
  );

  return {
    collections: availableCollections
  };
};
