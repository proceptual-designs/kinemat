import { describe, expect, it } from 'vitest';
import { packageAt, packageOf } from './thirdPartyNotices';

describe('third-party notices: which package a bundled file comes from', () => {
  it('finds plain and scoped packages, on Windows and POSIX paths', () => {
    expect(packageOf('/app/node_modules/fflate/esm/browser.js')).toBe('fflate');
    expect(packageOf('C:\\dev\\kinemat\\node_modules\\mp4box\\dist\\mp4box.all.js')).toBe('mp4box');
    expect(packageOf('/app/node_modules/@sveltejs/x/index.js')).toBe('@sveltejs/x');
    expect(packageOf('/app/node_modules/a/node_modules/b/index.js')).toBe('b'); // nested: the inner one
  });

  it('reads a nested copy from its own folder, not the top-level one', () => {
    expect(packageAt('/app/node_modules/a/node_modules/b/index.js')).toEqual({ name: 'b', dir: '/app/node_modules/a/node_modules/b' });
    expect(packageAt('C:\\app\\node_modules\\@s\\x\\y.js')).toEqual({ name: '@s/x', dir: 'C:/app/node_modules/@s/x' });
  });

  it("ignores Kinemat's own code and virtual modules", () => {
    expect(packageOf('/app/src/lib/app/samples.ts')).toBeNull();
    expect(packageOf('\0virtual:pwa-register')).toBeNull();
  });
});
