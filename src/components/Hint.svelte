<script lang="ts">
  /**
   * A short instruction in a strip just under the video (never over it, so it hides no handle or
   * object). It can be put away: swiped sideways on a phone, or with its × on a computer (the × is
   * also there for keyboards and screen readers on a phone, just not shown). Settings brings
   * hints back.
   */
  import { t } from '../lib/i18n';

  let { text, ondismiss }: { text: string; ondismiss?: () => void } = $props();

  const SWIPE = 60;
  let drag: { id: number; x: number } | null = null;
  let dx = $state(0);

  function down(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (!ondismiss || (e.target as Element).closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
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
    if (Math.abs(dx) > SWIPE) ondismiss?.();
    dx = 0;
  }
</script>

<div
  class="hint"
  class:dragging={dx !== 0}
  class:can-dismiss={!!ondismiss}
  style:translate="{dx}px 0"
  style:opacity={1 - Math.min(0.8, Math.abs(dx) / 150)}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={() => ((drag = null), (dx = 0))}
  role="note"
>
  <span>{text}</span>
  {#if ondismiss}
    <button type="button" class="x" aria-label={t('hint.dismiss')} onclick={() => ondismiss?.()}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  {/if}
</div>

<style>
  .hint {
    display: flex; align-items: center; justify-content: center; gap: 4px; min-height: 32px; box-sizing: border-box; margin: 0; padding: 4px 16px 4px 12px;
    background: var(--video-bg); color: #fff; border-top: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 0.8125rem; line-height: 1.3; text-align: center;
  }
  .hint.can-dismiss { touch-action: pan-y; }
  /* The ×'s 44 px hit area must not reach past the screen edge (no sideways scroll). */
  .hint { overflow-x: clip; }
  .hint:not(.dragging) { transition: translate 0.15s, opacity 0.15s; }
  .x {
    position: relative; flex: none; display: grid; place-items: center; width: 28px; height: 28px; min-width: 0; min-height: 0; margin: -4px -4px -4px 0; padding: 0;
    border: 0; border-radius: 50%; background: transparent; color: #fff;
  }
  /* A full-size target (44 px) around the small look. */
  .x::after { content: ''; position: absolute; inset: -8px; }
  .x:hover { background: rgba(255, 255, 255, 0.18); }
  /* Phones and tablets: swipe it away; the × stays for keyboards and screen readers, unseen until focused. */
  @media (hover: none) and (pointer: coarse) {
    .x:not(:focus-visible) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); margin: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .hint:not(.dragging) { transition: none; }
  }
</style>
