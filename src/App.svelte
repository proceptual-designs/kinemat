<script lang="ts">
  // The six visible steps from the SRS (section 7). Placeholder shell only.
  const steps = ['Clip', 'Scale', 'Axes', 'Track', 'Analyse', 'Export'] as const;
  let current = $state(0);
</script>

<div class="app">
  <header>
    <h1>Kinemat</h1>
  </header>

  <nav aria-label="Steps">
    {#each steps as step, i}
      <button
        type="button"
        class:active={i === current}
        aria-current={i === current ? 'step' : undefined}
        onclick={() => (current = i)}
      >
        {i + 1}. {step}
      </button>
    {/each}
  </nav>

  <main>
    <section class="video" aria-label="Video">
      <p>Open a video to begin.</p>
    </section>
    <section class="panel" aria-label={steps[current]}>
      <h2>{steps[current]}</h2>
      <p>Step content goes here.</p>
    </section>
  </main>
</div>

<style>
  .app { display: grid; grid-template-rows: auto auto 1fr; min-height: 100dvh; }
  header { padding: 0.5rem 1rem; background: var(--brand); color: #fff; }
  h1 { margin: 0; font-size: 1.1rem; }
  nav { display: flex; gap: 0.5rem; overflow-x: auto; padding: 0.5rem 1rem; background: var(--surface); border-bottom: 1px solid var(--line); }
  nav button { border: 1px solid var(--line); border-radius: 999px; padding: 0 1rem; background: var(--surface); white-space: nowrap; }
  nav button.active { background: var(--brand); color: #fff; border-color: var(--brand); }
  main { display: grid; grid-template-rows: minmax(40vh, 1fr) auto; }
  .video { display: grid; place-items: center; background: #0e1a22; color: #cfd8de; }
  .panel { padding: 1rem; background: var(--surface); border-top: 1px solid var(--line); border-radius: var(--radius) var(--radius) 0 0; }

  /* Medium: tablets and small Chromebooks */
  @media (min-width: 600px) {
    main { grid-template-rows: none; grid-template-columns: 3fr 2fr; }
    .panel { border-top: 0; border-left: 1px solid var(--line); border-radius: 0; }
  }
  /* Expanded: laptops */
  @media (min-width: 1024px) {
    main { grid-template-columns: 3fr 2fr; }
  }
</style>
