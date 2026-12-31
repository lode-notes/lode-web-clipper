import { t, initI18n, localize } from '../../lib/i18n';
import { pageMessages } from '../../lib/page-messages';
import { browser } from 'wxt/browser';
import { activeWebTab, captureActiveTab, sendToPage } from '../../lib/active-tab';
import type { CaptionChoice, CaptionRequest } from '../../lib/captions';
import { captureModes, type CaptureResponse, type Draft, type SectionResponse } from '../../lib/clip';
import { addClipTag, clipTags, rememberClip, suggestFromClips } from '../../lib/clip-history';
import { downloadFile, markdownFile, openAttachment, openClipExport } from '../../lib/download';
import {
  addHighlight, formatHighlights, highlightPage, highlightRegistration, hostPattern,
  readHighlights, removeHighlight, type HighlightResponse,
} from '../../lib/highlights';
import { releaseUnusedHostPermissions } from '../../lib/host-permissions';
import { normalizeFolder, noteFilename } from '../../lib/note-path';
import { captureSettings, clipTemplates, destination, latestDraft } from '../../lib/storage';
import { defaultTemplates, renderTemplate, selectTemplate } from '../../lib/templates';
import '../../assets/shared.css';

await initI18n(true);
localize(document, pageMessages);

const captureControls = document.querySelector<HTMLFieldSetElement>('#capture-controls')!;
const attachmentControls = document.querySelector<HTMLFieldSetElement>('#attachment-controls')!;
const screenshot = document.querySelector<HTMLButtonElement>('#screenshot')!;
const captionActions = document.querySelector<HTMLDivElement>('#caption-actions')!;
const captionTrack = document.querySelector<HTMLSelectElement>('#caption-track')!;
const highlightControls = document.querySelector<HTMLFieldSetElement>('#page-highlights')!;
const highlightList = document.querySelector<HTMLUListElement>('#highlight-list')!;
const highlightCount = document.querySelector<HTMLSpanElement>('#highlight-count')!;
const autoRestore = document.querySelector<HTMLButtonElement>('#highlight-auto')!;
const templateChoice = document.querySelector<HTMLSelectElement>('#template')!;
const includeHighlights = document.querySelector<HTMLInputElement>('#include-highlights')!;
const editor = document.querySelector<HTMLFieldSetElement>('#draft')!;
const draftTitle = document.querySelector<HTMLLegendElement>('#draft-title')!;
const source = document.querySelector<HTMLParagraphElement>('#draft-source')!;
const filename = document.querySelector<HTMLInputElement>('#filename')!;
const folder = document.querySelector<HTMLInputElement>('#draft-folder')!;
const markdown = document.querySelector<HTMLTextAreaElement>('#markdown')!;
const rebuild = document.querySelector<HTMLButtonElement>('#apply-template')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const sections = document.querySelector<HTMLButtonElement>('#sections')!;
const suggestedFolders = document.querySelector<HTMLDivElement>('#suggested-folders')!;
const suggestedTags = document.querySelector<HTMLDivElement>('#suggested-tags')!;

let templates = defaultTemplates;
let draft: Draft | null = null;
let currentPage: string | undefined;
let captionTab: Awaited<ReturnType<typeof activeWebTab>> | undefined;
let registration: Awaited<ReturnType<typeof highlightRegistration>> | undefined;
let autoEnabled = false;

function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : t('Something went wrong. Try again.');
}

function showDraft(value: Draft | null, defaultFolder = '') {
  draft = value;
  editor.hidden = !value;
  rebuild.hidden = !value?.capture;
  const template = templates.templates.find(({ id }) => id === value?.capture?.templateId);
  draftTitle.textContent = template ? t("Draft · {name}", { name: template.name }) : t('Draft');
  source.textContent = value?.source ?? '';
  source.title = source.textContent;
  filename.value = value?.filename ?? '';
  folder.value = value?.folder ?? defaultFolder;
  markdown.value = value?.markdown ?? '';
  void showSuggestions().catch(() => {});
}

async function showSuggestions() {
  const value = draft;
  suggestedFolders.hidden = suggestedTags.hidden = true;
  if (!value?.source) return;
  const { folders, tags } = await suggestFromClips(value.source);
  if (draft !== value) return;
  function fill(container: HTMLDivElement, values: string[], apply: (value: string) => void) {
    container.querySelector('.actions')!.replaceChildren(...values.map((value) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = value || t('Project root');
      button.addEventListener('click', () => {
        try {
          apply(value);
          storeEdits();
          void showSuggestions().catch(() => {});
        } catch (error) {
          report(error);
        }
      });
      return button;
    }));
    container.hidden = !values.length;
  }
  fill(suggestedFolders, folders.filter((value) => value !== folder.value), (value) => { folder.value = value; });
  const existing = new Set(clipTags(markdown.value));
  fill(suggestedTags, tags.filter((tag) => !existing.has(tag)), (tag) => { markdown.value = addClipTag(markdown.value, tag); });
}

async function run(action: () => Promise<void>) {
  captureControls.disabled = true;
  attachmentControls.disabled = true;
  highlightControls.disabled = true;
  editor.disabled = true;
  status.textContent = '';
  try {
    await action();
  } catch (error) {
    report(error);
  } finally {
    captureControls.disabled = !currentPage;
    attachmentControls.disabled = false;
    highlightControls.disabled = !currentPage;
    editor.disabled = false;
  }
}

async function render(capture: NonNullable<Draft['capture']>) {
  const settings = await destination.getValue();
  const saved = await readHighlights(highlightPage(capture.clip.metadata.source));
  capture.includeHighlights = capture.mode !== 'captions' && (capture.mode === 'highlights' || includeHighlights.checked);
  if (capture.mode === 'highlights' && !saved.length) throw new Error(t('There are no saved highlights on this page.'));
  const template = selectTemplate(templates, capture.clip.metadata.source, templateChoice.value);
  const rendered = renderTemplate(template, capture, settings.folder, formatHighlights(saved));
  await latestDraft.setValue(rendered);
  showDraft(rendered);
  status.textContent = t("Draft ready: {name}.", { name: template.name });
}

async function capture(mode: (typeof captureModes)[number]) {
  status.textContent = t('Capturing…');
  const settings = await captureSettings.getValue();
  const clip = await captureActiveTab(mode === 'highlights' ? 'link' : mode, settings.includePageChrome);
  if (mode === 'highlights') clip.content = '';
  await render({ clip, mode, captured: new Date().toISOString(), templateId: '', includeHighlights: true });
}

async function pickSections() {
  const tab = await activeWebTab();
  const result = await sendToPage<SectionResponse>(tab.id, '/content-scripts/capture.js', {
    type: 'sections-pick', page: tab.url,
  }).catch(() => { throw new Error(t('This page does not allow section picking.')); });
  if ('error' in result) throw new Error(result.error);
  if ('picking' in result) {
    window.close();
    return;
  }
  await render({ clip: result.clip, mode: 'sections', captured: new Date().toISOString(), templateId: '', includeHighlights: true });
  await browser.tabs.sendMessage(tab.id, { type: 'sections-clear', page: tab.url }, { frameId: 0 }).catch(() => {});
  sections.textContent = t('Pick sections');
}

async function captureScreenshot() {
  const tab = await activeWebTab();
  const image = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 92 });
  const current = await activeWebTab();
  if (current.id !== tab.id || current.url !== tab.url) throw new Error(t('The page changed while capturing the screenshot.'));
  if (!image) throw new Error(t('This browser could not capture the visible tab.'));
  await openAttachment({ kind: 'screenshot', image, title: tab.title });
}

async function showCaptionChoices(tab: Awaited<ReturnType<typeof activeWebTab>>) {
  const request: CaptionRequest = { type: 'caption-choices' };
  const result = await sendToPage<{ page: string; choices: CaptionChoice[] }>(
    tab.id, '/content-scripts/captions.js', request,
  ).catch(() => null);
  if (result?.page !== tab.url || !result.choices.length) return;
  captionTrack.replaceChildren(...result.choices.map(({ id, title, language }) =>
    new Option(language ? `${title} — ${language}` : title, id)));
  captionTrack.hidden = result.choices.length === 1;
  captionTab = tab;
  captionActions.hidden = false;
}

async function clipCaptions() {
  const tab = await activeWebTab();
  if (tab.id !== captionTab?.id || tab.url !== captionTab.url) throw new Error(t('The page changed. Reopen the clipper on the new page.'));
  status.textContent = t('Reading captions…');
  const request: CaptionRequest = { type: 'capture-captions', id: captionTrack.value, page: tab.url };
  const result = await sendToPage<CaptureResponse>(tab.id, '/content-scripts/captions.js', request);
  if ('error' in result) throw new Error(result.error);
  await render({ clip: result.clip, mode: 'captions', captured: new Date().toISOString(), templateId: '', includeHighlights: false });
}

function storeEdits() {
  if (!draft) return;
  draft = { ...draft, filename: filename.value, folder: folder.value, markdown: markdown.value };
  void latestDraft.setValue(draft).catch(() => {
    status.textContent = t('Could not keep a local copy. Save or download the draft before closing.');
  });
}

async function pageHighlight(action: 'highlight-selection' | 'highlight-restore') {
  const tab = await activeWebTab();
  const page = highlightPage(tab.url);
  if (page !== currentPage) throw new Error(t('The page changed. Reopen the clipper on the new page.'));
  let result: HighlightResponse;
  try {
    result = await sendToPage(tab.id, '/content-scripts/highlight.js', { type: action });
    await browser.scripting.insertCSS({ target: { tabId: tab.id }, files: ['/highlights.css'] });
  } catch {
    throw new Error(t('This page does not allow on-page highlighting.'));
  }
  if ('error' in result) throw new Error(result.error);
  if (result.page !== page) throw new Error(t('The page changed. Reopen the clipper on the new page.'));
  if (result.anchor) {
    await addHighlight(page, result.anchor);
    await showHighlights(page);
    status.textContent = t('Highlight saved.');
  } else {
    const count = result.restored ?? 0;
    status.textContent = count
      ? count === 1 ? t('Restored one highlight.') : t('Restored {count} highlights.', { count })
      : t('No saved quotes matched this page.');
  }
}

async function showHighlights(page: string) {
  const highlights = await readHighlights(page);
  highlightList.replaceChildren(...highlights.map(({ id, exact }) => {
    const row = document.createElement('li');
    const quote = document.createElement('span');
    quote.textContent = exact;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = t('Remove');
    remove.setAttribute('aria-label', t("Remove highlight: {value1}", { value1: exact.slice(0, 80) }));
    remove.addEventListener('click', () => void run(async () => {
      await removeHighlight(page, id);
      await showHighlights(page);
      status.textContent = t('Highlight removed.');
    }));
    row.append(quote, remove);
    return row;
  }));
  highlightList.hidden = !highlights.length;
  highlightCount.hidden = !highlights.length;
  highlightCount.textContent = String(highlights.length);
  document.querySelector<HTMLButtonElement>('#highlights')!.disabled = !highlights.length;
  document.querySelector<HTMLButtonElement>('#highlight-restore')!.disabled = !highlights.length;
}

function showAutoRestore() {
  autoRestore.hidden = !registration;
  autoRestore.textContent = autoEnabled ? t('Turn off auto-restore') : t('Auto-restore on this site');
}

async function toggleAutoRestore() {
  const site = registration;
  if (!site) return;
  if (autoEnabled) {
    await releaseUnusedHostPermissions(site.matches, async () => {
      await browser.scripting.unregisterContentScripts({ ids: [site.id] });
      autoEnabled = false;
      showAutoRestore();
    });
  } else {
    const tab = await activeWebTab();
    if (highlightPage(tab.url) !== currentPage) throw new Error(t('The page changed. Reopen the clipper on the new page.'));
    const origin = encodeURIComponent(new URL(tab.url).origin);
    await browser.tabs.create({ url: browser.runtime.getURL(`/site-access.html?site=${origin}`) });
    return;
  }
  status.textContent = t('Auto-restore is off for this site.');
}

async function saveToLodeNotes() {
  const text = requiredMarkdown();
  const name = noteFilename(filename.value);
  const subfolder = normalizeFolder(folder.value);

  if (import.meta.env.SAFARI || (import.meta.env.FIREFOX && (await browser.runtime.getPlatformInfo()).os === 'android')) {
    downloadFile(markdownFile(text), name);
    await rememberClip(draft?.source ?? '', subfolder, text).catch(() => {});
    status.textContent = subfolder
      ? t('Move the downloaded note to {folder} inside your Lode Notes project.', { folder: subfolder })
      : t('Move the downloaded note to your Lode Notes project folder.');
    return;
  }

  await openClipExport({ source: draft?.source ?? '', filename: name, folder: subfolder, markdown: text }, 'save');
}

function requiredMarkdown() {
  if (!markdown.value.trim()) throw new Error(t('The draft is empty.'));
  return markdown.value;
}

async function downloadMarkdown() {
  const text = requiredMarkdown();
  downloadFile(markdownFile(text), noteFilename(filename.value));
  try {
    await rememberClip(draft?.source ?? '', normalizeFolder(folder.value), text);
  } catch {
    // A standalone download still works when its suggested project folder is invalid.
  }
}

async function downloadWithImages() {
  await openClipExport({
    source: draft?.source ?? '',
    filename: filename.value,
    folder: normalizeFolder(folder.value),
    markdown: requiredMarkdown(),
  }, 'export');
}

for (const mode of captureModes) {
  document.getElementById(mode)!.addEventListener('click', () => void run(() => capture(mode)));
}
sections.addEventListener('click', () => void run(pickSections));
screenshot.addEventListener('click', () => void run(captureScreenshot));
document.getElementById('pdf')!.addEventListener('click', () => void run(async () => {
  const tab = await activeWebTab().catch(() => null);
  await openAttachment({ kind: 'pdf', source: tab?.url, title: tab?.title ?? '' });
}));
document.getElementById('captions')!.addEventListener('click', () => void run(clipCaptions));
for (const field of [filename, folder, markdown]) field.addEventListener('input', storeEdits);
document.getElementById('settings')!.addEventListener('click', () => {
  void browser.runtime.openOptionsPage().catch(report);
});
document.getElementById('highlight-add')!.addEventListener('click', () => void run(() => pageHighlight('highlight-selection')));
document.getElementById('highlight-restore')!.addEventListener('click', () => void run(() => pageHighlight('highlight-restore')));
autoRestore.addEventListener('click', () => void run(toggleAutoRestore));
document.getElementById('save')!.addEventListener('click', () => void run(saveToLodeNotes));
document.getElementById('download')!.addEventListener('click', () => void run(downloadMarkdown));
document.getElementById('download-images')!.addEventListener('click', () => void run(downloadWithImages));
rebuild.addEventListener('click', () => {
  if (draft?.capture) {
    const capture = { ...draft.capture };
    void run(() => render(capture));
  }
});
document.getElementById('discard')!.addEventListener('click', () => void run(async () => {
  await latestDraft.removeValue();
  showDraft(null);
  status.textContent = t('Draft discarded.');
}));

void run(async () => {
  const [value, settings, configured, tab] = await Promise.all([
    latestDraft.getValue(), destination.getValue(), clipTemplates.getValue(), activeWebTab().catch(() => null),
  ]);
  templates = configured;
  templateChoice.append(...templates.templates.map(({ id, name }) => new Option(name, id)));
  showDraft(value, settings.folder);
  if (!tab) {
    captureControls.hidden = true;
    highlightControls.hidden = true;
    document.getElementById('capture-unavailable')!.hidden = false;
    return;
  }
  currentPage = highlightPage(tab.url);
  screenshot.disabled = typeof browser.tabs.captureVisibleTab !== 'function';
  void browser.tabs.sendMessage(tab.id, { type: 'sections-status' }, { frameId: 0 }).then((result) => {
    if (result?.ready) sections.textContent = t('Clip sections');
  }).catch(() => {});
  void showCaptionChoices(tab);
  await showHighlights(currentPage);
  if (typeof browser.scripting.getRegisteredContentScripts === 'function') {
    const candidate = await highlightRegistration(hostPattern(new URL(tab.url)));
    const registered = await browser.scripting.getRegisteredContentScripts({ ids: [candidate.id] }).catch(() => null);
    if (registered) {
      registration = candidate;
      autoEnabled = !!registered.length;
      showAutoRestore();
    }
  }
});
