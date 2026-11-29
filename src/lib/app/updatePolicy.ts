/**
 * When to look for a new version of Kinemat, and when to install one (FR-SET-05, NFR-OFF-02).
 *
 * An installed app on a phone or iPad is usually resumed, not reloaded, so it can go weeks
 * without the browser checking for an update, and a waiting update only installs once every
 * Kinemat window is closed, which on iOS hardly ever happens. Offline copies got stuck on old
 * versions. So Kinemat checks itself while on Home (on arriving there, on coming back to the
 * screen, on reconnecting, and hourly), never while a project is open,
 * and installs a waiting update at a "launch": the first moments after a fresh load, or after
 * coming back from a long time away, while on Home or New project, before the student has touched
 * anything, with no other Kinemat tab answering. Projects are saved as they change, so the reload
 * loses nothing. Otherwise the update waits, and Home offers "Update now". A tab that did not
 * install the update itself reloads only when it is next on Home (see `pwa.svelte.ts`).
 */

/** Look again at most this often (the check is one small request for the service worker file). */
export const CHECK_EVERY_MS = 15 * 60 * 1000;
/** While open, look this often. */
export const CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** Coming back after this long counts as a launch. */
export const AWAY_COUNTS_AS_LAUNCH_MS = 30 * 60 * 1000;
/** A launch lasts this long, unless the student does something first. (The new version has to
 *  finish downloading within it; if it does not, it installs at the launch after.) */
export const LAUNCH_WINDOW_MS = 15 * 1000;

/** Whether to ask the server for a newer version now: only on Home (never during work in a
 *  project, Simon's request), only online, and not too often. */
export function shouldCheck(now: number, lastCheck: number | null, online: boolean, onHome: boolean): boolean {
  return onHome && online && (lastCheck === null || now - lastCheck >= CHECK_EVERY_MS);
}

export interface ApplyState {
  /** Milliseconds since the last launch: the page load, or coming back after a long time away. */
  sinceLaunchMs: number;
  /** The student has tapped, clicked or typed since that launch. */
  interacted: boolean;
  /** The current screen. */
  route: 'home' | 'new' | 'bin' | 'project' | 'about' | 'settings';
  /** Another Kinemat tab or window is open (it would be running the old version). */
  otherTabs: boolean;
}

/** Whether to install a waiting update now (a reload), rather than offer it on Home. */
export function shouldApplyNow(s: ApplyState): boolean {
  return s.sinceLaunchMs <= LAUNCH_WINDOW_MS && !s.interacted && (s.route === 'home' || s.route === 'new') && !s.otherTabs;
}

/** Whether coming back to the screen after `awayMs` hidden counts as a new launch. */
export function isRelaunch(awayMs: number): boolean {
  return awayMs >= AWAY_COUNTS_AS_LAUNCH_MS;
}
