<script lang="ts">
  /** An SVG layer over the video whose user units are upright image pixels, letterboxed exactly
   *  like the frame (object-fit: contain). Children get the screen-per-image-pixel scale so they
   *  can keep handles and lines a fixed size on screen. Only handles take pointer events. */
  import type { Snippet } from 'svelte';

  let {
    width,
    height,
    zoom = 1,
    children,
  }: {
    width: number;
    height: number;
    /** The video's zoom: a CSS transform, which a ResizeObserver does not see, so re-measure on change. */
    zoom?: number;
    children: Snippet<[number]>;
  } = $props();

  let svg: SVGSVGElement | undefined = $state();
  let scale = $state(1);

  $effect(() => {
    const el = svg;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) scale = Math.min(r.width / width, r.height / height);
    };
    void zoom;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });
</script>

<svg bind:this={svg} viewBox="0 0 {width} {height}" preserveAspectRatio="xMidYMid meet" overflow="hidden">
  {@render children(scale)}
</svg>

<style>
  /* touch-action here as well as on each handle: some engines (iOS Safari) ignore it on SVG children,
     and a pan would cancel the drag. Touches elsewhere fall through to the video (pointer-events). */
  svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; touch-action: none; }
</style>
