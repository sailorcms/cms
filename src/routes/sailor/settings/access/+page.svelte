<script lang="ts">
  import { untrack } from 'svelte';
  import { refreshAll } from '$app/navigation';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import Callout from 'sailorcms/components/sailor/Callout.svelte';
  import SegmentedControl from 'sailorcms/components/sailor/SegmentedControl.svelte';
  import OpenPagesField from 'sailorcms/components/sailor/settings/OpenPagesField.svelte';
  import SaveBar from 'sailorcms/components/sailor/settings/SaveBar.svelte';
  import SettingRow from 'sailorcms/components/sailor/settings/SettingRow.svelte';
  import SettingsCard from 'sailorcms/components/sailor/settings/SettingsCard.svelte';
  import SettingsPage from 'sailorcms/components/sailor/settings/SettingsPage.svelte';
  import { postAction } from 'sailorcms/components/sailor/settings/post-action';
  import { Input } from 'sailorcms/components/ui/input/index.js';
  import { ACCESS_LEVELS, type AccessLevel } from 'sailorcms/core/access/rules';
  import { toast } from 'sailorcms/core/ui/toast';
  import { m } from '$sailor/i18n';

  let { data } = $props();

  const stored = () => ({
    level: data.level as AccessLevel,
    password: '',
    openPages: [...data.openPages]
  });
  let values = $state(untrack(stored));
  let saving = $state(false);

  const dirty = $derived(
    values.level !== data.level ||
      values.password !== '' ||
      values.openPages.join('\n') !== data.openPages.join('\n')
  );

  const LABELS: Record<AccessLevel, () => string> = {
    public: m.settings_access_public,
    unlisted: m.settings_access_unlisted,
    password: m.settings_access_password
  };
  const HELP: Record<AccessLevel, () => string> = {
    public: m.settings_access_public_help,
    unlisted: m.settings_access_unlisted_help,
    password: m.settings_access_password_help
  };

  async function save() {
    saving = true;
    try {
      const result = await postAction('save', {
        level: values.level,
        password: values.password,
        openPage: values.openPages
      });
      if (!result.ok) {
        toast.error(result.error || m.settings_access_save_failed());
        return;
      }
      toast.success(m.settings_access_saved());
      await refreshAll();
      values = stored();
    } catch {
      toast.error(m.settings_access_save_failed());
    } finally {
      saving = false;
    }
  }
</script>

<svelte:head>
  <title>{m.settings_nav_access_label()} - Sailor CMS</title>
</svelte:head>

<SettingsPage>
  {#if data.level === 'password' && !data.hasPassword}
    <Callout icon={TriangleAlert}>{m.settings_access_no_password()}</Callout>
  {/if}
  {#if values.level === 'password' && data.addressHeader}
    <Callout icon={TriangleAlert}>
      {m.settings_access_shared_address({ setting: `ADDRESS_HEADER=${data.addressHeader}` })}
    </Callout>
  {/if}
  <SettingsCard>
    <SettingRow label={m.settings_access_level()} hint={HELP[values.level]()}>
      <SegmentedControl
        label={m.settings_access_level()}
        options={ACCESS_LEVELS.map((level) => ({ value: level, label: LABELS[level]() }))}
        value={values.level}
        onChange={(level) => (values.level = level)}
        disabled={!data.canUpdate || data.fromEnv.level}
      />
      {#if data.fromEnv.level}
        <p class="text-muted-foreground text-hint">
          {m.settings_access_from_env({ name: 'SITE_ACCESS' })}
        </p>
      {/if}
    </SettingRow>
    {#if values.level === 'password'}
      <SettingRow
        id="sitePassword"
        label={m.settings_access_password_field()}
        hint={m.settings_access_password_field_help()}
      >
        {#if data.fromEnv.password}
          <p class="text-muted-foreground text-hint">
            {m.settings_access_from_env({ name: 'SITE_PASSWORD' })}
          </p>
        {:else}
          <!-- Readable while typed: it's made to be passed on -->
          <Input
            id="sitePassword"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            bind:value={values.password}
            placeholder={data.hasPassword ? m.settings_access_password_keep() : undefined}
            disabled={!data.canUpdate}
          />
        {/if}
      </SettingRow>
    {/if}
    {#if values.level === 'password'}
      <SettingRow label={m.settings_access_open_pages()} hint={m.settings_access_open_pages_help()}>
        <OpenPagesField
          bind:value={values.openPages}
          pages={data.pages}
          disabled={!data.canUpdate}
        />
      </SettingRow>
    {/if}
  </SettingsCard>
</SettingsPage>

<SaveBar {dirty} {saving} onSave={save} onDiscard={() => (values = stored())} />
