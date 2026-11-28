<script lang="ts">
  /**
   * The Kinemat icon (the same drawing as public/favicon.svg): a thrown ball's marks. Decorative. In a testing
   * build it carries the BETA band, like public/beta/favicon.svg.
   */
  import { APP_BETA } from '../lib/app/pwa.svelte';

  let { size = 28 }: { size?: number } = $props();
  const clip = `appicon-${Math.random().toString(36).slice(2)}`;
</script>

<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" data-beta={APP_BETA || undefined}>
  {#if APP_BETA}
    <clipPath id={clip}><rect width="64" height="64" rx="14" /></clipPath>
    <g clip-path="url(#{clip})">
      <rect width="64" height="64" fill="#0b3d5c" />
      <rect y="53" width="64" height="11" fill="#f59f00" />
    </g>
    <g fill="#fff">
      <circle cx="12" cy="44" r="4" /><circle cx="22" cy="29" r="4" /><circle cx="32" cy="20" r="4" />
      <circle cx="42" cy="20" r="4" /><circle cx="52" cy="29" r="4" />
    </g>
    <text x="32" y="61.5" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="9" fill="#0b3d5c">BETA</text>
  {:else}
    <rect width="64" height="64" rx="14" fill="#0b3d5c" />
    <g fill="#fff">
      <circle cx="12" cy="48" r="4" /><circle cx="22" cy="31" r="4" /><circle cx="32" cy="22" r="4" />
      <circle cx="42" cy="22" r="4" /><circle cx="52" cy="31" r="4" />
    </g>
  {/if}
</svg>
