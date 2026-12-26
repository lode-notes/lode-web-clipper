import { browser } from 'wxt/browser';
import { activeWebTab, captureActiveTab, sendToPage } from '../../lib/active-tab';
import type { CaptionChoice, CaptionRequest } from '../../lib/captions';
import { captureModes, type CaptureResponse, type Draft } from '../../lib/clip';
import { downloadFile, markdownFile, openClipExport } from '../../lib/download';
import {
  addHighlight, formatHighlights, highlightPage, highlightRegistration, hostPattern,
  readHighlights, removeHighlight, type HighlightResponse,
} from '../../lib/highlights';
import { releaseUnusedHostPermissions } from '../../lib/host-permissions';
import { normalizeFolder, noteFilename } from '../../lib/note-path';
import { clipTemplates, destination, latestDraft } from '../../lib/storage';
import { defaultTemplates, renderTemplate, selectTemplate } from '../../lib/templates';
import '../../assets/shared.css';

const captureControls = document.querySelector<HTMLFieldSetElement>('#capture-controls')!;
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

let templates = defaultTemplates;
let draft: Draft | null = null;
let currentPage: string | undefined;
let captionTab: Awaited<ReturnType<typeof activeWebTab>> | undefined;
let registration: Awaited<ReturnType<typeof highlightRegistration>> | undefined;
let autoEnabled = false;

function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function showDraft(value: Draft | null, defaultFolder = '') {
  draft = value;
  editor.hidden = !value;
  rebuild.hidden = !value?.capture;
  const template = templates.templates.find(({ id }) => id === value?.capture?.templateId);
  draftTitle.textContent = template ? `Draft · ${template.name}` : 'Draft';
  source.textContent = value?.source ?? '';
  source.title = source.textContent;
  filename.value = value?.filename ?? '';
  folder.value = value?.folder ?? defaultFolder;
  markdown.value = value?.markdown ?? '';
}

async function run(action: () => Promise<void>) {
  captureControls.disabled = true;
  highlightControls.disabled = true;
  editor.disabled = true;
  status.textContent = '';
  try {
    await action();
  } catch (error) {
    report(error);
  } finally {
    captureControls.disabled = !currentPage;
    highlightControls.disabled = !currentPage;
    editor.disabled = false;
  }
}

async function render(capture: NonNullable<Draft['capture']>) {
  const settings = await destination.getValue();
  const saved = await readHighlights(highlightPage(capture.clip.metadata.source));
  capture.includeHighlights = capture.mode !== 'captions' && (capture.mode === 'highlights' || includeHighlights.checked);
  if (capture.mode === 'highlights' && !saved.length) throw new Error('There are no saved highlights on this page.');
  const template = selectTemplate(templates, capture.clip.metadata.source, templateChoice.value);
  const rendered = renderTemplate(template, capture, settings.folder, formatHighlights(saved));
  await latestDraft.setValue(rendered);
  showDraft(rendered);
  status.textContent = `Draft ready: ${template.name}.`;
}

async function capture(mode: (typeof captureModes)[number]) {
  status.textContent = 'Capturing…';
  const clip = await captureActiveTab(mode === 'highlights' ? 'link' : mode);
  if (mode === 'highlights') clip.content = '';
  await render({ clip, mode, captured: new Date().toISOString(), templateId: '', includeHighlights: true });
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
  if (tab.id !== captionTab?.id || tab.url !== captionTab.url) throw new Error('The page changed. Reopen the clipper on the new page.');
  status.textContent = 'Reading captions…';
  const request: CaptionRequest = { type: 'capture-captions', id: captionTrack.value, page: tab.url };
  const result = await sendToPage<CaptureResponse>(tab.id, '/content-scripts/captions.js', request);
  if ('error' in result) throw new Error(result.error);
  await render({ clip: result.clip, mode: 'captions', captured: new Date().toISOString(), templateId: '', includeHighlights: false });
}

function storeEdits() {
  if (!draft) return;
  draft = { ...draft, filename: filename.value, folder: folder.value, markdown: markdown.value };
  void latestDraft.setValue(draft).catch(() => {
    status.textContent = 'Could not keep a local copy. Save or download the draft before closing.';
  });
}

async function pageHighlight(action: 'highlight-selection' | 'highlight-restore') {
  const tab = await activeWebTab();
  const page = highlightPage(tab.url);
  if (page !== currentPage) throw new Error('The page changed. Reopen the clipper on the new page.');
  let result: HighlightResponse;
  try {
    result = await sendToPage(tab.id, '/content-scripts/highlight.js', { type: action });
    await browser.scripting.insertCSS({ target: { tabId: tab.id }, files: ['/highlights.css'] });
  } catch {
    throw new Error('This page does not allow on-page highlighting.');
  }
  if ('error' in result) throw new Error(result.error);
  if (result.page !== page) throw new Error('The page changed. Reopen the clipper on the new page.');
  if (result.anchor) {
    await addHighlight(page, result.anchor);
    await showHighlights(page);
    status.textContent = 'Highlight saved.';
  } else {
    const count = result.restored ?? 0;
    status.textContent = count ? `Restored ${count} ${count === 1 ? 'highlight' : 'highlights'}.` : 'No saved quotes matched this page.';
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
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove highlight: ${exact.slice(0, 80)}`);
    remove.addEventListener('click', () => void run(async () => {
      await removeHighlight(page, id);
      await showHighlights(page);
      status.textContent = 'Highlight removed.';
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
  autoRestore.textContent = autoEnabled ? 'Turn off auto-restore' : 'Auto-restore on this site';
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
    if (highlightPage(tab.url) !== currentPage) throw new Error('The page changed. Reopen the clipper on the new page.');
    const origin = encodeURIComponent(new URL(tab.url).origin);
    await browser.tabs.create({ url: browser.runtime.getURL(`/site-access.html?site=${origin}`) });
    return;
  }
  status.textContent = 'Auto-restore is off for this site.';
}

async function saveToLodeNotes() {
  const text = requiredMarkdown();
  const name = noteFilename(filename.value);
  const subfolder = normalizeFolder(folder.value);

  if (import.meta.env.SAFARI || (import.meta.env.FIREFOX && (await browser.runtime.getPlatformInfo()).os === 'android')) {
    const location = subfolder ? `${subfolder} inside your Lode Notes project` : 'your Lode Notes project folder';
    downloadFile(markdownFile(text), name);
    status.textContent = `Move the downloaded note to ${location}.`;
    return;
  }

  await openClipExport({ source: draft?.source ?? '', filename: name, folder: subfolder, markdown: text }, 'save');
}

function requiredMarkdown() {
  if (!markdown.value.trim()) throw new Error('The draft is empty.');
  return markdown.value;
}

async function downloadMarkdown() {
  downloadFile(markdownFile(requiredMarkdown()), noteFilename(filename.value));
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
  status.textContent = 'Draft discarded.';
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
