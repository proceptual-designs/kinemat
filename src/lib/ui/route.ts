/** Hash routes, so the static host needs no server rewrites and the PWA works offline. */
export type Route =
  | { name: 'home' }
  | { name: 'bin' }
  | { name: 'new' }
  | { name: 'about' }
  | { name: 'settings' }
  | { name: 'project'; id: string };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/\/+$/, '');
  if (path === '/bin') return { name: 'bin' };
  if (path === '/new') return { name: 'new' };
  if (path === '/about') return { name: 'about' };
  if (path === '/settings') return { name: 'settings' };
  const m = /^\/project\/([A-Za-z0-9_-]{1,64})$/.exec(path);
  if (m) return { name: 'project', id: m[1]! };
  return { name: 'home' };
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'bin':
      return '#/bin';
    case 'new':
      return '#/new';
    case 'about':
      return '#/about';
    case 'settings':
      return '#/settings';
    case 'project':
      return `#/project/${route.id}`;
  }
}
