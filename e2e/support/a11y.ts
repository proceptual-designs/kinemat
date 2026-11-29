import type { Page } from '@playwright/test';

/**
 * A small accessibility check run in the page (AT-09). The usual scanner, axe-core, is MPL-2.0,
 * which the project's licence rule does not allow, so this covers the WCAG 2.2 AA checks that
 * matter most here:
 * - 3.1.1 the page has a language
 * - 4.1.2 every visible control (button, link, input, select, slider, tab) has an accessible name
 * - 1.1.1 every image (img, svg role="img") has a text alternative
 * - 1.3.1 tables have header cells; ids are unique (labels and ARIA references depend on them)
 * - 2.5.8 every visible control is at least 24 by 24 CSS px (inline text links and visually hidden
 *   controls, clipped away until focused, excepted)
 * Colour contrast is checked separately against the theme tokens (src/lib/ui/contrast.test.ts).
 */
export async function a11yProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && !el.closest('[aria-hidden="true"], [inert]');
    };
    const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.getAttribute('class') ? `.${el.getAttribute('class')!.split(' ')[0]}` : ''} "${text(el).slice(0, 30)}"`;
    const name = (el: Element): string => {
      const aria = el.getAttribute('aria-label');
      if (aria?.trim()) return aria.trim();
      const by = el.getAttribute('aria-labelledby');
      if (by) {
        const t = by.split(/\s+/).map((id) => text(document.getElementById(id))).join(' ').trim();
        if (t) return t;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        const labels = el.labels ? [...el.labels].map((l) => text(l)).join(' ').trim() : '';
        if (labels) return labels;
        if (el instanceof HTMLInputElement && ['submit', 'button'].includes(el.type) && el.value) return el.value;
        return el.getAttribute('title') ?? '';
      }
      return text(el) || el.getAttribute('title') || (el.querySelector('img[alt]') as HTMLImageElement | null)?.alt || '';
    };

    if (!document.documentElement.lang) out.push('3.1.1: <html> has no lang');

    const controls = document.querySelectorAll(
      'button, a[href], input:not([type=hidden]), select, textarea, [role=slider], [role=button], [role=tab], [role=checkbox], [role=application], [tabindex]:not([tabindex="-1"])',
    );
    for (const el of controls) {
      // File inputs are visually hidden inside a visible label; check them by their label.
      const isFile = el instanceof HTMLInputElement && el.type === 'file';
      const box = isFile ? (el as HTMLInputElement).labels?.[0] ?? el : el;
      if (!visible(box)) continue;
      if (!name(el)) out.push(`4.1.2: no accessible name: ${describe(el)}`);
      const r = box.getBoundingClientRect();
      const inlineLink = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      // A visually hidden control (clipped away until focused, for keyboards and screen readers,
      // such as a hint's × on a phone) is not a pointer target.
      const clipped = /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(getComputedStyle(box).clip);
      if (!inlineLink && !clipped && (r.width < 23.5 || r.height < 23.5)) out.push(`2.5.8: target ${Math.round(r.width)}x${Math.round(r.height)}: ${describe(el)}`);
    }
    for (const img of document.querySelectorAll('img')) if (visible(img) && !img.hasAttribute('alt')) out.push(`1.1.1: img without alt: ${describe(img)}`);
    for (const svg of document.querySelectorAll('svg[role=img]')) if (visible(svg) && !name(svg)) out.push(`1.1.1: svg role=img without a name: ${describe(svg)}`);
    for (const table of document.querySelectorAll('table')) if (visible(table) && !table.querySelector('th')) out.push(`1.3.1: table without header cells`);
    const ids = new Map<string, number>();
    for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
    for (const [id, n] of ids) if (n > 1) out.push(`4.1.1: duplicate id "${id}" (${n} times)`);
    return out;
  });
}

/** Press Tab until `isTarget()` reports the wanted element has focus; fails if it is not in the tab order. */
export async function tabTo(page: Page, isTarget: () => Promise<boolean>, max = 150): Promise<void> {
  for (let i = 0; i < max; i++) {
    if (await isTarget()) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('not reachable with Tab');
}
