import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { can } from 'sailorcms/core/security.server';
import { db, globalTypes } from 'sailorcms/core/db/index.server';

export const load: PageServerLoad = async () => {
  if (!can('read', 'content')) error(403, 'Access denied');

  const globalTypesData = await db.select().from(globalTypes).all();

  return {
    globals: globalTypesData.map((globalType: any) => ({
      slug: globalType.slug,
      name: {
        singular: globalType.name_singular,
        plural: globalType.name_plural
      },
      description: globalType.description,
      icon: globalType.icon,
      dataType: globalType.data_type,
      options: JSON.parse(globalType.options || '{}')
    }))
  };
};
