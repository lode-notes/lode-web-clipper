import { t } from './i18n';
import { browser } from 'wxt/browser';

const lock = 'host-permissions';

export function releaseUnusedHostPermissions(origins: string[], beforeRelease?: () => Promise<void>) {
  // Wait for extension tabs using host access before unregistering or removing it.
  return navigator.locks.request(lock, async () => {
    await beforeRelease?.();
    const scripts = await browser.scripting.getRegisteredContentScripts?.() ?? [];
    const retained = new Set(scripts.flatMap(({ matches }) => matches ?? []));
    const granted = new Set((await browser.permissions.getAll()).origins);
    const unused = origins.filter((origin) => granted.has(origin) && !retained.has(origin));
    if (unused.length && !await browser.permissions.remove({ origins: unused })) {
      throw new Error(t('Could not remove site access. You can revoke it in your browser’s extension settings.'));
    }
  });
}

export async function useHostPermissions<T>(origins: string[], deniedMessage: string, use: () => Promise<T>) {
  // Firefox requires the request to start directly in the click handler.
  if (!await browser.permissions.request({ origins })) throw new Error(deniedMessage);
  try {
    return await navigator.locks.request(lock, { mode: 'shared' }, async () => {
      // Another tab may have released a shared grant while this request was pending.
      if (!await browser.permissions.contains({ origins })) throw new Error(t('Site access changed. Try again.'));
      return use();
    });
  } finally {
    await releaseUnusedHostPermissions(origins);
  }
}
