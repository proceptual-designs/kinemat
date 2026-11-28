/**
 * Third-party notices. The MIT, ISC and BSD licences of the libraries bundled into Kinemat ask for
 * their copyright notices to ship with it. This Vite plugin records every npm package that ends up
 * in the app or the video worker and writes their licence texts to `third-party-licences.txt`,
 * linked from the About screen (and precached, so it opens offline).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** The npm package a module file belongs to, or null for Kinemat's own code. */
export function packageOf(id: string): string | null {
  return packageAt(id)?.name ?? null;
}

/** The package's name and its own folder (a nested copy is read from where it is, not the top). */
export function packageAt(id: string): { name: string; dir: string } | null {
  const path = id.replace(/\\/g, '/').replace(/^\0/, '');
  const i = path.lastIndexOf('/node_modules/');
  if (i < 0) return null;
  const parts = path.slice(i + '/node_modules/'.length).split('/');
  if (!parts[0]) return null;
  const name = parts[0].startsWith('@') ? (parts[1] ? `${parts[0]}/${parts[1]}` : null) : parts[0];
  return name ? { name, dir: `${path.slice(0, i)}/node_modules/${name}` } : null;
}

/** One plugin for the app build and one for the worker build, sharing what they find. */
export function thirdPartyNotices(): { app: Plugin; worker: () => Plugin } {
  const found = new Map<string, string>(); // folder -> name
  const collect = (bundle: Record<string, { type: string; modules?: Record<string, { renderedLength: number }> }>) => {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== 'chunk' || !chunk.modules) continue;
      for (const [id, m] of Object.entries(chunk.modules)) {
        const pkg = packageAt(id);
        if (pkg && m.renderedLength > 0) found.set(pkg.dir, pkg.name);
      }
    }
  };
  const worker = (): Plugin => ({
    name: 'kinemat-third-party-notices-worker',
    generateBundle(_, bundle) {
      collect(bundle as never);
    },
  });
  const app: Plugin = {
    name: 'kinemat-third-party-notices',
    apply: 'build',
    generateBundle(_, bundle) {
      collect(bundle as never);
      const sections = [...found].sort((a, b) => a[1].localeCompare(b[1])).map(([dir, name]) => notice(dir, name));
      this.emitFile({
        type: 'asset',
        fileName: 'third-party-licences.txt',
        source:
          'Kinemat includes the following open-source software. Their licences ask for these notices to be\n' +
          'included with it. Kinemat itself is MIT-licensed (see LICENSE in its source repository).\n\n' +
          sections.join('\n\n' + '-'.repeat(72) + '\n\n') +
          '\n',
      });
    },
  };
  return { app, worker };
}

function notice(dir: string, pkg: string): string {
  if (!existsSync(join(dir, 'package.json'))) return `${pkg}\n\nLicence: see the package (its files were not found when building).`;
  const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version?: string; license?: string; homepage?: string };
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `Licence: ${meta.license ?? 'see the package'}`;
  return `${pkg} ${meta.version ?? ''} (${meta.license ?? 'unknown'})${meta.homepage ? `\n${meta.homepage}` : ''}\n\n${text}`;
}
