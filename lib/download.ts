import { browser } from 'wxt/browser';
import type { Draft } from './clip';

export function downloadFile(data: Blob, filename: string) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function markdownFile(text: string) {
  return new Blob([text], { type: 'text/markdown;charset=utf-8' });
}

type ClipExport = Pick<Draft, 'source' | 'filename' | 'folder' | 'markdown'>;
const exportKey = (id: string) => `clip-export:${id}`;

export async function openClipExport(draft: ClipExport, action: 'save' | 'export') {
  const id = crypto.randomUUID();
  const storage = browser.storage.session ?? browser.storage.local;
  const key = exportKey(id);
  await storage.set({ [key]: draft });
  try {
    await browser.tabs.create({ url: browser.runtime.getURL(`/site-access.html?${action}=${id}`) });
  } catch (error) {
    await storage.remove(key);
    throw error;
  }
}

export async function takeClipExport(id: string): Promise<ClipExport | undefined> {
  const storage = browser.storage.session ?? browser.storage.local;
  const key = exportKey(id);
  const record = await storage.get(key);
  await storage.remove(key);
  return record[key] as ClipExport | undefined;
}
