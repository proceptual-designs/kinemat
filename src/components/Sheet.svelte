<script lang="ts">
  /** Modal bottom sheet (phones) or centred dialog, on the native <dialog> element so focus is
   *  trapped and Esc closes it. Tapping the backdrop closes it too. A menu that comes from a
   *  button (`anchor`) is a bottom sheet on phones and, from 600 px wide, a dropdown attached to
   *  that button (see `menuPlace.ts`). */
  import type { Snippet } from 'svelte';
  import { placeMenu } from '../lib/ui/menuPlace';

  let {
    open,
    onclose,
    label,
    variant = 'sheet',
    role = 'dialog',
    anchor = null,
    children,
  }: {
    open: boolean;
    onclose: () => void;
    label: string;
    variant?: 'sheet' | 'dialog';
    role?: 'dialog' | 'alertdialog';
    /** The button that opened this menu: on tablets and computers the menu drops down from it. */
    anchor?: HTMLElement | null;
    children: Snippet;
  } = $props();

  let el: HTMLDialogElement | undefined = $state();
  const wideQuery = matchMedia('(min-width: 600px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const change = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', change);
    return () => wideQuery.removeEventListener('change', change);
  });
  const dropdown = $derived(!!anchor && wide && variant === 'sheet');

  /** Put the dropdown under (or above) its button, inside the window. */
  function position() {
    if (!el || !anchor || !dropdown) return;
    const r = el.getBoundingClientRect();
    const p = placeMenu(anchor.getBoundingClientRect(), r.width, r.height, innerWidth, innerHeight);
    el.style.left = `${p.left}px`;
    el.style.top = `${p.top}px`;
  }

  $effect(() => {
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
    if (open && dropdown) position();
    else el.style.left = el.style.top = '';
  });

  $effect(() => {
    if (!open || !dropdown) return;
    addEventListener('resize', position);
    return () => removeEventListener('resize', position);
  });
</script>

<dialog
  bind:this={el}
  class={dropdown ? 'menu' : variant}
  {role}
  aria-label={label}
  onclose={() => open && onclose()}
  onclick={(e) => e.target === el && onclose()}
>
  <div class="body">
    {#if variant === 'sheet' && !dropdown}<div class="grip" aria-hidden="true"></div>{/if}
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
  /* Attached to its button: no dimmed page behind, a light shadow, placed by position(). */
  .menu {
    position: fixed;
    inset: auto;
    margin: 0;
    width: 320px;
    max-height: calc(100dvh - 16px);
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  }
  .menu::backdrop { background: transparent; }
  /* A dropdown closes on Esc or a click outside it: its Close or Cancel button (marked
     data-sheet-close) is only needed on phones. Rows can be a little tighter for a mouse. */
  .menu :global([data-sheet-close]) { display: none; }
  .menu :global(.mi) { min-height: 44px; }
  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 10px 16px calc(18px + env(safe-area-inset-bottom));
  }
  .dialog .body { padding: 18px 16px 16px; }
  .menu .body { gap: 4px; padding: 10px 12px 12px; }
  .grip {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--line-strong);
    margin: 0 auto 4px;
  }
</style>
