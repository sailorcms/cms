<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import * as Command from 'sailorcms/components/ui/command/index.js';
  import * as Popover from 'sailorcms/components/ui/popover/index.js';
  import { Button } from 'sailorcms/components/ui/button/index.js';
  import { normalizeOpenPath, parsePageRef } from 'sailorcms/core/access/rules';
  import type { SitePage } from 'sailorcms/core/access/site-pages.server';
  import { findSitePages } from 'sailorcms/remote/access.remote';
  import { m } from '$sailor/i18n';
  import Card from '../Card.svelte';
  import IconAction from '../editor/IconAction.svelte';

  /**
   * What's open to everyone while the site needs a password: pages picked from the site,
   * kept by id so they stay open in every language when a slug changes, and addresses
   * typed in, for routes Sailor doesn't know.
   */
  let {
    value = $bindable(),
    pages,
    disabled = false
  }: {
    /** Page ids and addresses. */
    value: string[];
    /** The published pages among them. */
    pages: SitePage[];
    disabled?: boolean;
  } = $props();

  let open = $state(false);
  let search = $state('');
  let found = $state<SitePage[]>([]);
  let picked = $state<SitePage[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asked = 0;

  // The last list shows until a new one is in, so a page just picked leaves it here
  const offered = $derived(found.filter(({ id }) => !value.includes(id)));

  // An address is typed with its slash; a word without one is a search
  const typed = $derived(search.trim().startsWith('/') ? normalizeOpenPath(search) : null);

  async function find(term: string) {
    const turn = ++asked;
    const result = await findSitePages({ search: term, open: value }).catch(() => []);
    if (turn === asked) found = result;
  }

  function onSearch(term: string) {
    search = term;
    clearTimeout(timer);
    timer = setTimeout(() => find(term), 200);
  }

  function add(entry: string) {
    if (!value.includes(entry)) value = [...value, entry];
    clearTimeout(timer);
    open = false;
    search = '';
  }

  function addPage(page: SitePage) {
    picked = [...picked, page];
    add(page.id);
  }

  function describe(entry: string): { label: string; detail: string } {
    const known = [...pages, ...picked];
    if (parsePageRef(entry)) {
      const page = known.find(({ id }) => id === entry);
      return page
        ? { label: page.title || page.paths[0], detail: page.paths.join(', ') }
        : { label: m.settings_access_open_gone(), detail: m.settings_access_open_gone_detail() };
    }
    if (entry.endsWith('/*')) return { label: entry, detail: m.settings_access_open_under() };
    const page = known.find(({ paths }) => paths.includes(entry));
    return { label: entry, detail: page?.title || m.settings_access_open_unknown() };
  }
</script>

{#if value.length === 0}
  <p class="text-muted-foreground text-hint">{m.settings_access_open_pages_empty()}</p>
{:else}
  <Card divided class="overflow-hidden">
    {#each value as entry (entry)}
      {const { label, detail } = $derived(describe(entry))}
      <div class="flex items-center gap-3 py-2 pr-2 pl-4">
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-sm font-medium">{label}</span>
          <span class="text-muted-foreground text-hint truncate">{detail}</span>
        </span>
        {#if !disabled}
          <IconAction
            icon={X}
            label={m.settings_access_open_remove({ path: label })}
            onclick={() => (value = value.filter((other) => other !== entry))}
          />
        {/if}
      </div>
    {/each}
  </Card>
{/if}

{#if !disabled}
  <Popover.Root bind:open onOpenChange={(now) => now && find(search)}>
    <Popover.Trigger>
      {#snippet child({ props }: { props: Record<string, unknown> })}
        <Button {...props} variant="outline" class="self-start">
          <Plus />{m.settings_access_open_add()}
        </Button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content class="w-80 p-0" align="start">
      <Command.Root shouldFilter={false}>
        <Command.Input
          value={search}
          oninput={(e) => onSearch((e.currentTarget as HTMLInputElement).value)}
          placeholder={m.settings_access_open_search()}
        />
        <Command.List>
          {#if typed}
            <Command.Group>
              <Command.Item value={`typed:${typed}`} onSelect={() => add(typed)}>
                <span class="truncate">{m.settings_access_open_use({ path: typed })}</span>
              </Command.Item>
            </Command.Group>
          {:else if offered.length === 0}
            <Command.Empty>{m.settings_access_open_none()}</Command.Empty>
          {/if}
          {#if offered.length > 0}
            <Command.Group>
              {#each offered as page (page.id)}
                <Command.Item value={page.id} onSelect={() => addPage(page)}>
                  <span class="flex min-w-0 flex-col">
                    <span class="truncate">{page.title || page.paths[0]}</span>
                    <span class="text-muted-foreground text-hint truncate">
                      {page.paths.join(', ')}
                    </span>
                  </span>
                </Command.Item>
              {/each}
            </Command.Group>
          {/if}
        </Command.List>
      </Command.Root>
    </Popover.Content>
  </Popover.Root>
{/if}
