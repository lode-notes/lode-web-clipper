import { storage } from 'wxt/utils/storage';
import type { Draft } from './clip';
import { defaultTemplates, type TemplateSet } from './templates';

export const destination = storage.defineItem<{ folder: string }>('local:destination', {
  fallback: { folder: '' },
});

export const latestDraft = storage.defineItem<Draft>('local:latestDraft');
export const clipTemplates = storage.defineItem<TemplateSet>('local:templates', { fallback: defaultTemplates });
