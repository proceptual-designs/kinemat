/**
 * Installing Kinemat as an app (FR-SET-04). Chrome, Edge and Android fire `beforeinstallprompt`
 * when the app can be installed: we keep the event and show "Install Kinemat" on Home, which opens
 * the browser's own install dialog. iPhone and iPad have no such event (Share, Add to Home Screen:
 * Home shows a tip instead); Firefox on a computer cannot install web apps, so nothing is offered.
 */

/** The non-standard event Chromium browsers fire (not in TypeScript's DOM types). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const install = $state({ canInstall: false, installed: false });

let deferred: InstallPromptEvent | null = null;

/** Running as an installed app (its own window, not a browser tab). */
export function runningInstalled(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function startInstall(): void {
  install.installed = runningInstalled();
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // our own button instead of the browser's mini bar
    deferred = e as InstallPromptEvent;
    install.canInstall = !install.installed;
  });
  addEventListener('appinstalled', () => {
    deferred = null;
    install.canInstall = false;
    install.installed = true;
  });
}

/** Open the browser's install dialog. Resolves true if the student installed it. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // each event can prompt only once
  install.canInstall = false;
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    return outcome === 'accepted';
  } catch {
    return false;
  }
}
