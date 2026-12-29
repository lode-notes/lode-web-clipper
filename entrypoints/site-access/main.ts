import { browser } from 'wxt/browser';
import { bundleAttachments, planAttachments } from '../../lib/attachments';
import { rememberClip } from '../../lib/clip-history';
import { downloadFile, markdownFile, saveProjectFile, takeClipExport } from '../../lib/download';
import { highlightRegistration, hostPattern } from '../../lib/highlights';
import { useHostPermissions } from '../../lib/host-permissions';
import { noteFilename } from '../../lib/note-path';
import '../../assets/shared.css';

const title = document.querySelector<HTMLHeadingElement>('#title')!;
const detail = document.querySelector<HTMLParagraphElement>('#detail')!;
const button = document.querySelector<HTMLButtonElement>('#continue')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

async function prepareRestore(site: string) {
  const url = new URL(site);
  if (!/^https?:$/.test(url.protocol) || site !== url.origin) throw new Error('Open site access from the clipper popup.');
  const registration = await highlightRegistration(hostPattern(url));
  title.textContent = 'Restore highlights automatically';
  detail.textContent = `Allow Lode to restore highlights when you revisit ${url.hostname}.`;
  button.textContent = 'Allow auto-restore';
  return async () => {
    await useHostPermissions(
      registration.matches,
      'Site access was not granted. You can still restore highlights manually.',
      async () => {
        try {
          await browser.scripting.registerContentScripts([registration]);
        } catch (error) {
          if (!(await browser.scripting.getRegisteredContentScripts({ ids: [registration.id] })).length) throw error;
        }
      },
    );
    button.hidden = true;
    status.textContent = 'Automatic restoration is on. You can close this tab.';
  };
}

async function prepareDownload(id: string) {
  title.textContent = 'Download clip with images';
  const draft = await takeClipExport(id);
  if (!draft?.markdown.trim()) throw new Error('No draft to download. Capture a clip from the popup first.');
  const plan = planAttachments(draft.markdown, draft.source);
  const filename = noteFilename(draft.filename);
  if (!plan.urls.length) {
    detail.textContent = `No web images found in ${filename}.`;
    button.textContent = 'Download .md';
    return async () => {
      downloadFile(markdownFile(draft.markdown), filename);
      await rememberClip(draft.source, draft.folder ?? '', draft.markdown).catch(() => {});
    };
  }
  detail.textContent = `Allow access to image sites to bundle ${filename} and its images. Unpack the ZIP into your Lode Notes project folder.`;
  button.textContent = 'Download ZIP';
  return async () => {
    const bundle = await useHostPermissions(
      plan.origins,
      'Image site access was not granted. Use Download .md in the popup to keep the original links.',
      () => {
        status.textContent = 'Downloading images…';
        return bundleAttachments(draft.markdown, draft.filename, draft.folder ?? '', plan);
      },
    );
    downloadFile(bundle.file, bundle.filename);
    await rememberClip(draft.source, draft.folder ?? '', draft.markdown).catch(() => {});
    status.textContent = `ZIP ready: ${bundle.attached} attached, ${bundle.skipped} left as links.`;
  };
}

async function prepareSave(id: string) {
  document.title = 'Save to Lode Notes';
  title.textContent = document.title;
  const draft = await takeClipExport(id);
  if (!draft?.markdown.trim()) throw new Error('No draft to save. Open the clipper popup to try again.');
  const filename = noteFilename(draft.filename);
  const location = draft.folder ? `${draft.folder} inside your Lode Notes project` : 'your Lode Notes project folder';
  detail.textContent = `Save ${filename} in ${location}.`;
  button.textContent = 'Save .md';
  const file = markdownFile(draft.markdown);
  return async () => {
    await saveProjectFile(file, filename);
    await rememberClip(draft.source, draft.folder ?? '', draft.markdown).catch(() => {});
    status.textContent = 'Check your browser’s downloads for the save status.';
  };
}

function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : 'Could not complete this action.';
}

async function load() {
  const params = new URLSearchParams(location.search);
  const site = params.get('site');
  const id = params.get('export');
  const save = params.get('save');
  if (!site && !id && !save) throw new Error('Open this page from the clipper popup.');
  const action = save ? await prepareSave(save) : site ? await prepareRestore(site) : await prepareDownload(id!);
  button.disabled = false;
  const run = () => {
    button.disabled = true;
    status.textContent = '';
    void action().catch(report).finally(() => { button.disabled = false; });
  };
  button.addEventListener('click', run);
  if (save) run();
}

void load().catch(report);
