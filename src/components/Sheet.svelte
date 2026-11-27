<script lang="ts">
  /** Modal bottom sheet (phones) or centred dialog, on the native <dialog> element so focus is
   *  trapped and Esc closes it. Tapping the backdrop closes it too. */
  import type { Snippet } from 'svelte';

  let {
    open,
    onclose,
    label,
    variant = 'sheet',
    role = 'dialog',
    children,
  }: {
    open: boolean;
    onclose: () => void;
    label: string;
    variant?: 'sheet' | 'dialog';
    role?: 'dialog' | 'alertdialog';
    children: Snippet;
  } = $props();

  let el: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  });
</script>

<dialog
  bind:this={el}
  class={variant}
  {role}
  aria-label={label}
  onclose={() => open && onclose()}
  onclick={(e) => e.target === el && onclose()}
>
  <div class="body">
    {#if variant === 'sheet'}<div class="grip" aria-hidden="true"></div>{/if}
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    border: 0;
    padding: 0;
    background: var(--surface);
    color: var(--ink);
    max-width: 560px;
  }
  dialog::backdrop { background: var(--scrim); }
  .sheet {
    width: 100%;
    margin: auto auto 0;
    border-radius: 16px 16px 0 0;
    box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.2);
  }
  .dialog {
    width: min(100% - 32px, 420px);
    margin: auto;
    border-radius: 16px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.3);
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 10px 16px calc(18px + env(safe-area-inset-bottom));
  }
  .dialog .body { padding: 18px 16px 16px; }
  .grip {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--line-strong);
    margin: 0 auto 4px;
  }
</style>
