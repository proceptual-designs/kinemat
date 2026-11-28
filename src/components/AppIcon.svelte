<script lang="ts">
  /** The Kinemat icon (the same drawing as public/favicon.svg): a thrown ball's marks. Decorative. */
  let { size = 28 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
  <rect width="64" height="64" rx="14" fill="#0b3d5c" />
  <g fill="#fff">
    <circle cx="12" cy="48" r="4" /><circle cx="22" cy="31" r="4" /><circle cx="32" cy="22" r="4" />
    <circle cx="42" cy="22" r="4" /><circle cx="52" cy="31" r="4" />
  </g>
</svg>
