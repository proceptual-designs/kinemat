import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize } from 'node:path';

/**
 * A tiny static server for the built app (dist/) whose sw.js can be switched to a "new version",
 * to test updates. Playwright cannot intercept the browser's own service worker script fetches.
 */
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.wasm': 'application/wasm',
};

export interface VersionServer {
  url: string;
  /** Serve sw.js with one extra line from now on: the browser sees a new version. */
  deployNewVersion(): void;
  /** A slow network: hold every sw.js answer this long (0 to stop). */
  delaySw(ms: number): void;
  /** An unreliable network: cut the connection on every sw.js request (false to stop). */
  dropSw(drop: boolean): void;
  close(): Promise<void>;
}

export async function startVersionServer(root = 'dist'): Promise<VersionServer> {
  let version = 1;
  let swDelay = 0;
  let swDrop = false;
  const server: Server = createServer(async (req, res) => {
    let rel: string;
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      rel = normalize(path === '/' ? '/index.html' : path).replace(/^([/\\])+/, '');
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (rel.startsWith('..')) {
      res.writeHead(403).end();
      return;
    }
    if (rel === 'sw.js' && swDrop) {
      res.socket?.destroy();
      return;
    }
    if (rel === 'sw.js' && swDelay > 0) await new Promise((r) => setTimeout(r, swDelay));
    try {
      let body: Buffer | string = await readFile(join(root, rel));
      if (rel === 'sw.js' && version > 1) body = body.toString('utf8') + `\n// version ${version}\n`;
      res.writeHead(200, { 'Content-Type': TYPES[extname(rel)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    url: `http://localhost:${port}`,
    deployNewVersion: () => void version++,
    delaySw: (ms) => void (swDelay = ms),
    dropSw: (drop) => void (swDrop = drop),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
