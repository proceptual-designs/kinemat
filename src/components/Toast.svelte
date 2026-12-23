<script lang="ts" module>
  export interface ToastMessage {
    id: number;
    text: string;
    undo?: () => void | Promise<void>;
  }
</script>

<script lang="ts">
  /** A short message with an optional action, such as Undo (UX-06). It goes by itself after a few
   *  seconds, or at once with the close button or a sideways swipe (finger, pen or mouse). */
  import { t } from '../lib/i18n';

  let { message, ondismiss }: { message: ToastMessage | null; ondismiss: () => void } = $props();

  /** A swipe further than this (CSS px) dismisses; a shorter one springs back. */
  const SWIPE = 70;
  let dx = $state(0);
  let drag: { id: number; x: number } | null = null;

  $effect(() => {
    if (!message) return;
    dx = 0;
    drag = null; // a drag cut short by the last notice closing must not carry over
    const timer = setTimeout(ondismiss, message.undo ? 10_000 : 4_000);
    return () => clearTimeout(timer);
  });

  function down(e: PointerEvent & { currentTarget: HTMLElement }) {
    if ((e.target as Element).closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // pointer already gone
    }
  }
  function move(e: PointerEvent) {
    if (drag && e.pointerId === drag.id) dx = e.clientX - drag.x;
  }
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (Math.abs(dx) > SWIPE) ondismiss();
    else dx = 0;
  }
</script>

<div class="host" role="status" aria-live="polite">
  {#if message}
    <div
      class="toast"
      class:dragging={dx !== 0}
      style:transform="translateX({dx}px)"
      style:opacity={1 - Math.min(0.8, Math.abs(dx) / 200)}
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={() => ((drag = null), (dx = 0))}
      onlostpointercapture={(e) => {
        if (drag && e.pointerId === drag.id) up(e);
      }}
      role="presentation"
    >
      <span class="text">{message.text}</span>
      {#if message.undo}
        <button
          type="button"
          class="action"
          onclick={async () => {
            await message.undo?.();
            ondismiss();
          }}>{t('toast.undo')}</button
        >
      {/if}
      <button type="button" class="close" aria-label={t('toast.dismiss')} onclick={ondismiss}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  {/if}
</div>

<style>
  .host {
    position: fixed;
    left: 16px;
    right: 16px;
    bottom: calc(140px + env(safe-area-inset-bottom));
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 10;
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    max-width: 480px;
    min-height: 52px;
    padding: 0 4px 0 16px;
    border-radius: var(--radius);
    background: var(--toast-bg);
    color: var(--toast-ink);
    font-size: 0.9375rem;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
    touch-action: pan-y; /* horizontal swipes are ours; vertical scrolling still works */
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
    transition: transform 0.15s ease-out, opacity 0.15s ease-out;
  }
  .toast.dragging { transition: none; }
  .text { flex: 1; padding: 8px 0; } /* a message of several lines stays clear of the edges */
  button {
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--toast-action);
    font-size: 0.9375rem;
    font-weight: 700;
  }
  .action { padding: 0 14px; }
  .close { width: var(--tap); padding: 0; display: grid; place-items: center; color: var(--toast-ink); opacity: 0.8; }
</style>
