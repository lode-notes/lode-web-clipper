import { storage } from 'wxt/utils/storage';
import type { Draft } from './clip';
import { defaultTemplates, type TemplateSet } from './templates';

export const destination = storage.defineItem<{ folder: string }>('local:destination', {
  fallback: { folder: '' },
});

export const latestDraft = storage.defineItem<Draft>('local:latestDraft');
export const clipTemplates = storage.defineItem<TemplateSet>('local:templates', { fallback: defaultTemplates });

export const captureSettings = storage.defineItem<{
  includePageChrome: boolean;
  attachmentFolder: string;
  screenshotColor: string;
  suggestions: boolean;
}>('local:captureSettings', {
  fallback: { includePageChrome: true, attachmentFolder: 'attachments', screenshotColor: '#dc2626', suggestions: true },
});
