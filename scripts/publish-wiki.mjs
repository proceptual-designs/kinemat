// Publish docs/wiki/ to the GitHub wiki (https://github.com/proceptual-designs/kinemat/wiki).
// docs/wiki/ is the source: it is reviewed with the code, so the guide stays true to the app. The
// wiki is a separate git repository; this copies the pages across, turning `Page.md` links (which
// work in the repository) into `Page` links (which work in the wiki), then commits and pushes.
//
//   npm run wiki:publish            publish
//   npm run wiki:publish -- --dry   show what would change, push nothing
//
// The wiki repository only exists once the first wiki page has been made on github.com.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIKI = 'https://github.com/proceptual-designs/kinemat.wiki.git';
const dry = process.argv.includes('--dry');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString();

/** `[text](Page.md)` and `[text](Page.md#part)` become wiki links; outside links stay as they are. */
export function toWikiLinks(markdown) {
  return markdown.replace(/\]\(([A-Za-z0-9_-]+)\.md(#[^)]*)?\)/g, (_, page, hash) => `](${page}${hash ?? ''})`);
}

function publish() {
  if (git('.', 'status', '--porcelain', '--', 'docs/wiki').trim()) {
    console.error('docs/wiki has changes that are not committed. Commit them first, so the wiki matches a commit.');
    process.exit(1);
  }
  const dir = mkdtempSync(join(tmpdir(), 'kinemat-wiki-'));
  try {
    try {
      git(dir, 'clone', '--quiet', WIKI, '.');
    } catch {
      console.error('Could not clone the wiki. Make the first page on github.com (Wiki tab, Create the first page), then try again.');
      process.exit(1);
    }
    const pages = readdirSync('docs/wiki').filter((f) => f.endsWith('.md'));
    for (const f of readdirSync(dir)) if (f.endsWith('.md') && !pages.includes(f)) rmSync(join(dir, f));
    for (const f of pages) writeFileSync(join(dir, f), toWikiLinks(readFileSync(join('docs/wiki', f), 'utf8')));
    git(dir, 'add', '-A');
    const changes = git(dir, 'status', '--porcelain').trim();
    if (!changes) {
      console.log('The wiki is already up to date.');
    } else if (dry) {
      console.log('Would change:\n' + changes);
    } else {
      const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim();
      git(dir, 'commit', '--quiet', '-m', `Update from docs/wiki at ${sha}`);
      git(dir, 'push', '--quiet');
      console.log('Published:\n' + changes);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Run only as a script (npm run wiki:publish), not when imported (for example by a test).
if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) publish();
