import { browser } from 'wxt/browser';

export interface QuoteAnchor {
  exact: string;
  prefix: string;
  suffix: string;
}

export interface SavedHighlight extends QuoteAnchor {
  id: string;
}

export type HighlightResponse = { page: string; anchor?: QuoteAnchor; restored?: number } | { error: string };

const storageKey = (page: string) => `highlights:${page}`;

export function highlightPage(url: string): string {
  const page = new URL(url);
  // Ordinary fragments share a document; keep hash-based application routes separate.
  if (!/^#!?\//.test(page.hash)) page.hash = '';
  return page.href;
}

export function hostPattern(url: URL): string {
  return `${url.protocol}//${url.hostname}/*`;
}

export async function readHighlights(page: string): Promise<SavedHighlight[]> {
  const key = storageKey(page);
  const stored = await browser.storage.local.get(key);
  return (stored[key] as SavedHighlight[] | undefined) ?? [];
}

export function highlightsChanged(changes: object, page: string) {
  return Object.hasOwn(changes, storageKey(page));
}

// Popup windows share the extension origin and can modify the same page concurrently.
async function updateHighlights(page: string, update: (previous: SavedHighlight[]) => SavedHighlight[]) {
  const key = storageKey(page);
  await navigator.locks.request(key, async () => {
    const next = update(await readHighlights(page));
    if (next.length) await browser.storage.local.set({ [key]: next });
    else await browser.storage.local.remove(key);
  });
}

export function addHighlight(page: string, anchor: QuoteAnchor) {
  return updateHighlights(page, (previous) => [...previous, { ...anchor, id: crypto.randomUUID() }]);
}

export function removeHighlight(page: string, id: string) {
  return updateHighlights(page, (previous) => previous.filter((highlight) => highlight.id !== id));
}

export function formatHighlights(highlights: SavedHighlight[]): string {
  if (!highlights.length) return '';
  const quotes = highlights.map(({ exact }) => `> ${exact.replace(/[\\`*_[\]{}()<>~!#|=&$]/g, '\\$&')}`);
  return `## Highlights\n\n${quotes.join('\n\n')}`;
}

export async function highlightRegistration(pattern: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pattern));
  const id = `highlights-${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  return {
    id,
    matches: [pattern],
    js: ['content-scripts/highlight.js'],
    css: ['highlights.css'],
    runAt: 'document_idle' as const,
  };
}
