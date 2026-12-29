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

export async function saveProjectFile(file: Blob, filename: string) {
  if (import.meta.env.SAFARI || (import.meta.env.FIREFOX && (await browser.runtime.getPlatformInfo()).os === 'android')) {
    downloadFile(file, filename);
    return false;
  }
  const url = URL.createObjectURL(file);
  try {
    await browser.downloads.download({ url, filename, saveAs: true, conflictAction: 'uniquify' });
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

type ClipExport = Pick<Draft, 'source' | 'filename' | 'folder' | 'markdown'>;
export type AttachmentCapture =
  | { kind: 'pdf'; source?: string; title: string }
  | { kind: 'screenshot'; image: string; title: string };

export function openClipExport(draft: ClipExport, action: 'save' | 'export') {
  return openTransfer(draft, 'site-access', action);
}

export function openAttachment(capture: AttachmentCapture) {
  return openTransfer(capture, 'attachment', 'capture');
}

async function openTransfer(data: ClipExport | AttachmentCapture, page: 'site-access' | 'attachment', action: string) {
  const id = crypto.randomUUID();
  const storage = browser.storage.session ?? browser.storage.local;
  const key = `clip-export:${id}`;
  await storage.set({ [key]: data });
  try {
    await browser.tabs.create({ url: browser.runtime.getURL(`/${page}.html?${action}=${id}`) });
  } catch (error) {
    await storage.remove(key);
    throw error;
  }
}

export function takeClipExport(id: string) {
  return takeTransfer<ClipExport>(id);
}

export function takeAttachment(id: string) {
  return takeTransfer<AttachmentCapture>(id);
}

async function takeTransfer<T>(id: string): Promise<T | undefined> {
  const storage = browser.storage.session ?? browser.storage.local;
  const key = `clip-export:${id}`;
  const record = await storage.get(key);
  await storage.remove(key);
  return record[key] as T | undefined;
}
