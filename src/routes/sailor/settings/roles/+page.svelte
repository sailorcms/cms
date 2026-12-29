<script lang="ts">
  import { untrack } from 'svelte';
  import { refreshAll } from '$app/navigation';
  import SaveBar from 'sailorcms/components/sailor/settings/SaveBar.svelte';
  import SettingRow from 'sailorcms/components/sailor/settings/SettingRow.svelte';
  import SettingsCard from 'sailorcms/components/sailor/settings/SettingsCard.svelte';
  import { postAction } from 'sailorcms/components/sailor/settings/post-action';
  import { Switch } from 'sailorcms/components/ui/switch/index.js';
  import { toast } from 'sailorcms/core/ui/toast';
  import SettingsPage from 'sailorcms/components/sailor/settings/SettingsPage.svelte';
  import { Badge } from 'sailorcms/components/ui/badge/index.js';
  import DataTable from 'sailorcms/components/sailor/table/DataTable.svelte';
  import { m } from '$sailor/i18n';
  import type {
    BetterAuthResource,
    BetterAuthAction,
    RoleDefinition
  } from 'sailorcms/core/settings/types';

  const { data } = $props();

  let allowRegistration = $state(untrack(() => data.allowRegistration));
  let saving = $state(false);
  const dirty = $derived(allowRegistration !== data.allowRegistration);
  const defaultRole = $derived(
    data.roleSettings.definitions[data.roleSettings.defaultRole]?.name ??
      data.roleSettings.defaultRole
  );

  async function save() {
    saving = true;
    try {
      const result = await postAction('save', allowRegistration ? { allowRegistration: 'on' } : {});
      if (!result.ok) {
        toast.error(result.error || m.settings_roles_save_failed());
        return;
      }
      toast.success(m.settings_roles_saved());
      await refreshAll();
    } catch {
      toast.error(m.settings_roles_save_failed());
    } finally {
      saving = false;
    }
  }

  const resources: BetterAuthResource[] = ['content', 'files', 'users', 'settings'];
  const actions: BetterAuthAction[] = ['create', 'read', 'update', 'delete'];

  type Row = RoleDefinition & { id: string; isAdmin: boolean; isDefault: boolean };

  const rows = $derived<Row[]>(
    Object.entries(data.roleSettings?.definitions ?? {}).map(([id, role]) => ({
      ...role,
      id,
      isAdmin: data.roleSettings?.adminRoles.includes(id) ?? false,
      isDefault: id === data.roleSettings?.defaultRole
    }))
  );

  // Resources and actions are fixed by the permission model, so each has its own text
  const resourceLabel: Record<BetterAuthResource, () => string> = {
    content: m.settings_roles_resource_content,
    files: m.settings_roles_resource_files,
    users: m.settings_roles_resource_users,
    settings: m.settings_roles_resource_settings
  };
  const actionLabel: Record<BetterAuthAction, () => string> = {
    create: m.settings_roles_action_create,
    read: m.settings_roles_action_read,
    update: m.settings_roles_action_update,
    delete: m.settings_roles_action_delete
  };

  const columns = [
    { key: 'role', label: m.users_col_role() },
    ...resources.map((resource) => ({
      key: resource,
      label: resourceLabel[resource](),
      width: 150
    }))
  ];
</script>

<svelte:head>
  <title>{m.settings_roles_page_title()} - Sailor CMS</title>
</svelte:head>

<SettingsPage>
  <SettingsCard>
    <SettingRow
      id="allowRegistration"
      label={m.settings_field_user_registration()}
      hint={m.settings_user_registration_help({ role: defaultRole })}
    >
      <Switch id="allowRegistration" bind:checked={allowRegistration} disabled={!data.canUpdate} />
    </SettingRow>
  </SettingsCard>
  <DataTable items={rows} {columns}>
    {#snippet cellRenderer(item: Row, column: { key: string })}
      {#if column.key === 'role'}
        <div class="flex min-w-0 flex-col gap-1">
          <span class="flex flex-wrap items-center gap-2">
            <span class="font-medium">{item.name}</span>
            {#if item.isAdmin}<Badge>{m.settings_roles_admin_badge()}</Badge>{/if}
            {#if item.isDefault}
              <Badge variant="secondary">{m.settings_roles_default_badge()}</Badge>
            {/if}
          </span>
          {#if item.description}
            <span class="text-muted-foreground text-hint whitespace-normal">
              {item.description}
            </span>
          {/if}
        </div>
      {:else}
        {const granted = $derived(item.permissions?.[column.key as BetterAuthResource] ?? [])}
        <span class="flex gap-1">
          {#each actions as action (action)}
            {const label = $derived(actionLabel[action]())}
            <span
              title={granted.includes(action)
                ? label
                : m.settings_roles_action_denied({ action: label })}
              aria-hidden="true"
              class={[
                'flex size-6 items-center justify-center rounded text-xs font-semibold uppercase',
                granted.includes(action)
                  ? 'bg-primary/15 text-primary-ink'
                  : 'bg-muted text-muted-foreground'
              ]}
            >
              {label.charAt(0)}
            </span>
          {/each}
          <span class="sr-only">
            {granted.length
              ? granted.map((action) => actionLabel[action]()).join(', ')
              : m.settings_roles_none()}
          </span>
        </span>
      {/if}
    {/snippet}
  </DataTable>
</SettingsPage>

<SaveBar
  {dirty}
  {saving}
  onSave={save}
  onDiscard={() => (allowRegistration = data.allowRegistration)}
/>
