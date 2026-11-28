// Run make_gif.py with whichever Python this machine has (python3 on macOS and Linux; python or
// py on Windows). Pillow is needed: pip install pillow.
import { spawnSync } from 'node:child_process';

for (const cmd of ['python3', 'python', 'py']) {
  const r = spawnSync(cmd, ['scripts/readme-gif/make_gif.py'], { stdio: 'inherit' });
  if (!r.error && r.status === 0) process.exit(0);
  if (!r.error) process.exit(r.status ?? 1); // Python ran but the script failed: report that
}
console.error('Python 3 with Pillow is needed to make the GIF (pip install pillow).');
process.exit(1);
