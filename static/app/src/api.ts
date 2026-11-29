// One door to the backend. Inside Forge it calls the app resolver through @forge/bridge. Anywhere else (the Vite
// preview, tests, screenshots) it uses the in-memory mock backend, so the page runs without a Jira site.
//
// @forge/bridge is imported lazily, only inside Forge: its module body asks the Custom UI frame for a bridge as soon
// as it loads, and outside Forge that throws an uncaught error that leaves the page blank.
const bridge = () => import('@forge/bridge');

/** Forge injects `globalThis.__bridge` into the Custom UI frame; a plain browser has none. */
export function inForge(): boolean {
  return typeof globalThis !== 'undefined' && '__bridge' in globalThis;
}

/** Technical detail goes to the console only; people see a themed state (design 1.4). */
export function reportError(where: string, e: unknown): void {
  console.error(`[app] ${where} failed`, e);
}

/** A Custom UI frame cannot navigate the Jira page itself: inside Forge the bridge router opens the link. */
export function openLink(url: string): void {
  if (inForge()) {
    bridge().then((b) => b.router.open(url)).catch((e: unknown) => reportError('router.open', e));
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

export async function enableForgeTheme(): Promise<void> {
  await (await bridge()).view.theme.enable();
}

export async function invoke<T>(name: string, payload?: Record<string, unknown>): Promise<T> {
  if (inForge()) return (await (await bridge()).invoke(name, payload)) as T;
  const { mockInvoke } = await import('./mock/overview');
  return (await mockInvoke(name, payload ?? {})) as T;
}
