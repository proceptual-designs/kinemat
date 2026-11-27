#!/usr/bin/env node
/**
 * Claude Code PreToolUse hook: every `git commit` Claude runs must follow a code review of the
 * exact pending changes.
 *
 *   Hook mode (stdin = hook JSON): allows any command that is not a git commit. For a commit, it
 *   fingerprints all pending changes in the repository the commit runs in (the tree git would
 *   write if everything, including new and deleted files, were staged; staging itself does not
 *   change it) and allows the commit only if a review was recorded for that fingerprint. Any edit
 *   after the review changes the fingerprint, so each set of changes needs its own review. If the
 *   repository cannot be worked out, or the changes cannot be read, the commit is blocked.
 *
 *   node .claude/hooks/require-review.mjs --mark "<review summary>"
 *     Records a review of the current pending changes. The summary is saved under
 *     .git/claude-reviews/ (outside the repository) as an audit trail.
 *
 * Only Claude's commits pass through this hook; commits made by hand are not affected.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const git = (args, opts = {}) => execFileSync('git', args, { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...opts });

function repoRoot(cwd = process.cwd()) {
  return git(['rev-parse', '--show-toplevel'], { cwd }).toString().trim();
}

/** The git directory, which is a file (not a folder) in worktrees and submodules, so ask git. */
const gitDir = (root) => git(['rev-parse', '--absolute-git-dir'], { cwd: root }).toString().trim();

/**
 * Fingerprint of everything that could be committed, whether staged or not: the tree git would
 * write if every change, new file and deletion were staged. Built in a throwaway copy of the
 * index (the real one is untouched), so `git add` after the review does not change it.
 */
function fingerprint(root) {
  const dir = join(gitDir(root), 'claude-reviews');
  mkdirSync(dir, { recursive: true });
  const tmpIndex = join(dir, `index-${process.pid}`);
  const realIndex = join(gitDir(root), 'index');
  try {
    if (existsSync(realIndex)) copyFileSync(realIndex, tmpIndex);
    const env = { ...process.env, GIT_INDEX_FILE: tmpIndex };
    git(['add', '-A', '--', '.'], { cwd: root, env });
    return git(['write-tree'], { cwd: root, env }).toString().trim();
  } finally {
    rmSync(tmpIndex, { force: true });
  }
}

/** Review notes live in the git directory, outside the repository's files. */
const reviewDir = (root) => join(gitDir(root), 'claude-reviews');
const markerFile = (root) => join(reviewDir(root), 'pending-ok');

function mark(summary) {
  if (!summary || summary.trim().length < 20) {
    console.error('Give a short summary of the review (at least 20 characters): what was checked and what was found or fixed.');
    process.exit(2);
  }
  const root = repoRoot();
  const fp = fingerprint(root);
  mkdirSync(reviewDir(root), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(join(reviewDir(root), `${stamp}-${fp.slice(0, 12)}.md`), `# Code review ${new Date().toISOString()}\n\nPending-changes fingerprint: ${fp}\n\n${summary.trim()}\n`);
  writeFileSync(markerFile(root), fp);
  console.log(`Review recorded for pending changes ${fp.slice(0, 12)}. Commit now, without changing anything first.`);
}

/**
 * Mask a shell command so regexes see only real command words: heredoc bodies become spaces and
 * each quoted string becomes "QQQ" of the same length (a quoted path to git keeps its "git"
 * ending). Lengths are preserved, so positions in the mask line up with the original text.
 */
function mask(command) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return command
    .replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?\n[\t ]*\1\b/g, blank)
    .replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, (q) => {
      // Only a string that is wholly a path to git ("C:/Program Files/Git/cmd/git.exe") keeps "git".
      // A path has no spaces, except a Windows path such as "C:/Program Files/...".
      const git = /^["'](?:[A-Za-z]:[\\/][^"';&|]*|[^"'\s;&|]*)[\\/](git(?:\.exe)?)["']$/i.exec(q);
      if (git) return ' '.repeat(q.length - git[1].length - 1) + git[1] + ' ';
      return q[0] + 'Q'.repeat(Math.max(0, q.length - 2)) + q[q.length - 1];
    });
}

const END = String.raw`(?=$|[\s;&|)\x60])`;
// Global options before the subcommand: -C dir, -c x=y, --opt, --opt=v, --opt v. Case-sensitive.
const OPT = String.raw`(?:-C\s+\S+|-c\s+\S+|--[\w-]+(?:=\S+|\s+(?!commit${END})[^-\s;&|]\S*)?)`;
// git, git.exe or a path to it, the options, then "commit" as a whole word (not commit-tree or
// commit-graph). It may start a command part (after && ; | or a newline), a subshell ( or $(,
// or backticks.
const COMMIT = new RegExp(String.raw`(^|[;&|(\s\x60])((?:\S*[\\/])?git(?:\.exe)?)((?:\s+${OPT})*)\s+commit${END}`);
const NESTED = /(?:^|\s)(?:-c|-lc|-Command|\/c)\s+(["'])/g;
// cd, Set-Location or pushd, optional flags (cd /d, cd -P, Set-Location -Path), then the path,
// which stops at a command separator.
const CD = /(^|[;&|(\s\x60])(?:cd|Set-Location|pushd)(?:\s+(?:\/d|-[LP]|-Path|-LiteralPath))*\s+([^\s;&|)\x60]+)/gi;
// Options and variables that point git at a repository other than its working directory.
const OTHER_REPO = /(?:^|\s)--(?:git-dir|work-tree)\b|(?:^|[\s;&|])(?:\$env:)?GIT_(?:DIR|WORK_TREE)\s*=/i;

const unquote = (p) => p.replace(/^(["'])([\s\S]*)\1$/, '$2');

/**
 * If the command runs `git commit`, the directory it commits in; otherwise null. The directory
 * starts at `cwd`, follows any `cd`/`Set-Location`/`pushd` before the commit, then any `-C dir`
 * given to git. Only unquoted command words count; paths may be quoted.
 */
export function commitDirectory(command, cwd) {
  const masked = mask(command);

  // A quoted string that is itself a command (bash -c "...", pwsh -Command "...", cmd /c "...").
  for (const m of masked.matchAll(NESTED)) {
    const open = m.index + m[0].length - 1;
    const close = masked.indexOf(m[1], open + 1);
    if (close < 0) continue;
    const inner = command.slice(open + 1, close).replace(/\\"/g, '"');
    const dir = commitDirectory(inner, cwd);
    if (dir) return dir;
  }

  const hit = COMMIT.exec(masked);
  if (!hit) return null;
  // One commit per command: a second one could be in another repository, which this check would
  // not look at.
  if ([...masked.matchAll(new RegExp(COMMIT.source, 'g'))].length > 1) {
    return { unsupported: true, reason: 'more than one commit in one command; commit once per command' };
  }
  const gitAt = hit.index + hit[1].length;
  // Anything up to the commit that points git elsewhere (an earlier `export GIT_DIR=...` counts
  // too). This may also block a harmless command; blocking is the safe direction.
  if (OTHER_REPO.test(masked.slice(0, hit.index + hit[0].length))) {
    return { unsupported: true, reason: 'it does not follow --git-dir, --work-tree, GIT_DIR or GIT_WORK_TREE; use git -C <repository> commit' };
  }

  // A `cd` inside a ( ) or $( ) group that closes before the commit does not move the commit, so
  // blank such groups out (keeping lengths) before following cd.
  let prefix = masked.slice(0, gitAt);
  for (let prev = ''; prev !== prefix; ) {
    prev = prefix;
    prefix = prefix.replace(/\([^()]*\)/g, (g) => ' '.repeat(g.length));
  }
  let dir = cwd;
  for (const m of prefix.matchAll(CD)) {
    const at = m.index + m[0].length - m[2].length;
    const target = unquote(command.slice(at, at + m[2].length));
    // cd ~, cd - and cd $VAR depend on the shell; do not guess.
    if (/^[~$%-]/.test(target)) return { unsupported: true, reason: `it cannot follow "cd ${target}"; cd to an explicit path, or use git -C` };
    dir = resolve(dir, target);
  }
  // Each -C applies relative to the one before it, as git does.
  const optsAt = gitAt + hit[2].length;
  for (const c of hit[3].matchAll(/(?:^|\s)-C\s+(\S+)/g)) {
    const at = optsAt + c.index + c[0].length - c[1].length;
    dir = resolve(dir, unquote(command.slice(at, at + c[1].length)));
  }
  return dir;
}

function respond(decision, reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } }));
  process.exit(0);
}

function hook(input) {
  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    // Unreadable input: block only if it could be a commit (fail closed), else stay out of the way.
    if (/\bgit\b[\s\S]*\bcommit\b/.test(input)) respond('deny', 'Commit blocked: the review check could not read the command. Retry, or ask the user to commit by hand.');
    process.exit(0);
  }
  const command = String(payload?.tool_input?.command ?? '');
  const cwd = payload?.cwd || process.cwd();
  const dir = commitDirectory(command, cwd);
  if (!dir) process.exit(0);
  if (typeof dir === 'object') respond('deny', `Commit blocked by the review check: ${dir.reason}.`);
  if (process.env.GIT_DIR || process.env.GIT_WORK_TREE) {
    respond('deny', 'Commit blocked by the review check: it does not follow GIT_DIR or GIT_WORK_TREE set in the environment; unset them and use git -C <repository> commit.');
  }

  // The repository the commit runs in. If that cannot be worked out, block rather than guess
  // (fail closed): checking some other repository could let an unreviewed commit through.
  let root = '';
  try {
    root = repoRoot(dir);
  } catch {
    respond('deny', `Commit blocked: the review check could not tell which git repository this commit is for (${dir}). Run it from inside the repository, or ask the user to commit by hand.`);
  }

  let fp = '';
  let reviewed = '';
  try {
    fp = fingerprint(root);
    const marker = markerFile(root);
    reviewed = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : '';
  } catch (err) {
    respond('deny', `Commit blocked: the review check could not read the pending changes (${err instanceof Error ? err.message : String(err)}). Fix the cause, or ask the user to commit by hand.`);
  }
  // The record is not deleted here: this runs before the commit, which may still fail (for
  // example in a pre-commit hook) and be retried. Once anything changes, the fingerprint no
  // longer matches, so the record cannot cover different changes.
  if (reviewed === fp) process.exit(0);
  respond(
    'deny',
    [
      'Commit blocked: every commit needs a code review of the pending changes first (project rule).',
      reviewed ? 'A review was recorded, but the changes have changed since; review again.' : 'No review is recorded for the current changes.',
      'Do this: (1) run the code-review skill (/code-review) on the current diff; (2) fix real problems it finds, or say why not;',
      '(3) run checks if code changed (npm run check, npm test, npm run build);',
      `(4) record the review in a separate command, run from inside ${root}: node <path to>/.claude/hooks/require-review.mjs --mark "<what was reviewed, findings, what was fixed>";`,
      '(5) retry the same commit without editing anything in between.',
    ].join(' '),
  );
}

const args = process.argv.slice(2);
if (args[0] === '--mark') {
  mark(args.slice(1).join(' '));
} else if (args[0] === '--fingerprint') {
  console.log(fingerprint(repoRoot()));
} else {
  let data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => (data += c));
  process.stdin.on('end', () => hook(data));
}
