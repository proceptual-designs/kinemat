<script lang="ts" module>
  export interface ToastMessage {
    id: number;
    text: string;
    undo?: () => void | Promise<void>;
  }
</script>

<script lang="ts">
  /** A short message with an optional action, such as Undo (UX-06). */
  import { t } from '../lib/i18n';

  let { message, ondismiss }: { message: ToastMessage | null; ondismiss: () => void } = $props();

  $effect(() => {
    if (!message) return;
    const timer = setTimeout(ondismiss, message.undo ? 10_000 : 4_000);
    return () => clearTimeout(timer);
  });
</script>

<div class="host" role="status" aria-live="polite">
  {#if message}
    <div class="toast">
      <span>{message.text}</span>
      {#if message.undo}
        <button
          type="button"
          onclick={async () => {
            await message.undo?.();
            ondismiss();
          }}>{t('toast.undo')}</button
        >
      {/if}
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
    gap: 10px;
    width: 100%;
    max-width: 480px;
    min-height: 52px;
    padding: 0 6px 0 16px;
    border-radius: var(--radius);
    background: var(--toast-bg);
    color: var(--toast-ink);
    font-size: 15px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  }
  span { flex: 1; }
  button {
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--toast-action);
    font-size: 15px;
    font-weight: 700;
    padding: 0 14px;
  }
</style>
