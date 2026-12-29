import { error, fail } from '@sveltejs/kit';
import { can, roleSettings } from 'sailorcms/core/security.server';
import { SystemSettingsService } from 'sailorcms/core/services/settings.server';
import { log } from 'sailorcms/core/utils/logger';
import { m } from '$sailor/i18n';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
  if (!can('read', 'settings')) error(403, 'Access denied');

  // Get shared settings data from layout
  const { settingsData } = await parent();

  // Create header actions for payload preview
  const headerActions = [];
  headerActions.push({
    type: 'payload-preview',
    props: {
      type: 'settings',
      id: 'settings',
      title: m.payload_title_roles(),
      expandedCategory: 'roles',
      initialPayload: settingsData
    }
  });

  return {
    roleSettings,
    allowRegistration: await SystemSettingsService.isRegistrationEnabled(),
    canUpdate: can('update', 'settings'),
    headerActions
  };
};

export const actions: Actions = {
  save: async ({ request }) => {
    if (!can('update', 'settings')) {
      return fail(403, { error: 'You do not have permission to update settings' });
    }
    try {
      const form = await request.formData();
      await SystemSettingsService.setRegistrationEnabled(form.get('allowRegistration') === 'on');
      return { success: true };
    } catch (err) {
      log.error('Could not save the sign-up setting', {}, err as Error);
      return fail(500, { error: m.settings_roles_save_failed() });
    }
  }
};
