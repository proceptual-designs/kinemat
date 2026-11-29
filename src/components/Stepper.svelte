<script lang="ts" module>
  export type StepId = 'clip' | 'scale' | 'axes' | 'track' | 'analyse' | 'export';
  export const STEPS: StepId[] = ['clip', 'scale', 'axes', 'track', 'analyse', 'export'];
</script>

<script lang="ts">
  /** The six visible steps (SRS section 7). Done steps show a tick; any step can be revisited (UX-08). */
  import { t, type StringKey } from '../lib/i18n';

  let { current, done, onselect }: { current: StepId; done: Partial<Record<StepId, boolean>>; onselect: (s: StepId) => void } = $props();
</script>

<nav aria-label={t('step.steps')}>
  {#each STEPS as step, i}
    <button
      type="button"
      class:cur={step === current}
      class:done={done[step] && step !== current}
      aria-current={step === current ? 'step' : undefined}
      aria-label={`${i + 1}. ${t(`step.${step}` as StringKey)}${done[step] ? `, ${t('step.done')}` : ''}`}
      onclick={() => onselect(step)}
    >
      <span class="n" aria-hidden="true">
        {#if done[step] && step !== current}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
        {:else}{i + 1}{/if}
      </span>
      <span aria-hidden="true">{t(`step.${step}` as StringKey)}</span>
    </button>
  {/each}
</nav>

<style>
  nav { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); background: var(--surface); border-bottom: 1px solid var(--line); }
  button {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
    min-height: 56px; min-width: 0; padding: 0; border: 0; border-bottom: 3px solid transparent;
    background: transparent; font-size: 0.75rem; color: var(--muted);
  }
  .n {
    width: 22px; height: 22px; border-radius: 50%; border: 1.5px solid currentColor;
    display: grid; place-items: center; font-size: 0.6875rem; font-weight: 700;
  }
  .done { color: var(--ink); }
  .done .n { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
  .cur { color: var(--brand); font-weight: 700; border-bottom-color: var(--accent); }
  .cur .n { border-width: 2.5px; }
</style>
