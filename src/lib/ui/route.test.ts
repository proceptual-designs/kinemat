import { describe, expect, it } from 'vitest';
import { parseRoute, routeHref } from './route';

describe('parseRoute', () => {
  it('reads the known routes', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('#/')).toEqual({ name: 'home' });
    expect(parseRoute('#/bin')).toEqual({ name: 'bin' });
    expect(parseRoute('#/project/abc-123')).toEqual({ name: 'project', id: 'abc-123' });
  });
  it('falls back to home for anything else', () => {
    expect(parseRoute('#/project/../../x')).toEqual({ name: 'home' });
    expect(parseRoute('#/nope')).toEqual({ name: 'home' });
  });
  it('round-trips', () => {
    for (const r of [{ name: 'home' }, { name: 'bin' }, { name: 'project', id: 'p1' }] as const) {
      expect(parseRoute(routeHref(r))).toEqual(r);
    }
  });
});

describe('the About screen route', () => {
  it('round-trips', () => {
    expect(parseRoute('#/about')).toEqual({ name: 'about' });
    expect(routeHref({ name: 'about' })).toBe('#/about');
  });
});

describe('the Settings screen route', () => {
  it('round-trips', () => {
    expect(parseRoute('#/settings')).toEqual({ name: 'settings' });
    expect(routeHref({ name: 'settings' })).toBe('#/settings');
  });
});
