import { t, initI18n, localize } from '../../lib/i18n';
import { pageMessages } from '../../lib/page-messages';
import { browser } from 'wxt/browser';
import { bundleAttachments, planAttachments } from '../../lib/attachments';
import { rememberClip } from '../../lib/clip-history';
import { downloadFile, markdownFile, saveProjectFile, takeClipExport } from '../../lib/download';
import { highlightRegistration, hostPattern } from '../../lib/highlights';
import { useHostPermissions } from '../../lib/host-permissions';
import { noteFilename } from '../../lib/note-path';
import '../../assets/shared.css';

await initI18n(true);
localize(document, pageMessages);

const title = document.querySelector<HTMLHeadingElement>('#title')!;
const detail = document.querySelector<HTMLParagraphElement>('#detail')!;
const button = document.querySelector<HTMLButtonElement>('#continue')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

async function prepareRestore(site: string) {
  const url = new URL(site);
  if (!/^https?:$/.test(url.protocol) || site !== url.origin) throw new Error(t('Open site access from the clipper popup.'));
  const registration = await highlightRegistration(hostPattern(url));
  title.textContent = t('Restore highlights automatically');
  detail.textContent = t("Allow Lode to restore highlights when you revisit {hostname}.", { hostname: url.hostname });
  button.textContent = t('Allow auto-restore');
  return async () => {
    await useHostPermissions(
      registration.matches,
      t('Site access was not granted. You can still restore highlights manually.'),
      async () => {
        try {
          await browser.scripting.registerContentScripts([registration]);
        } catch (error) {
          if (!(await browser.scripting.getRegisteredContentScripts({ ids: [registration.id] })).length) throw error;
        }
      },
    );
    button.hidden = true;
    status.textContent = t('Automatic restoration is on. You can close this tab.');
  };
}

async function prepareDownload(id: string) {
  title.textContent = t('Download clip with images');
  const draft = await takeClipExport(id);
  if (!draft?.markdown.trim()) throw new Error(t('No draft to download. Capture a clip from the popup first.'));
  const plan = planAttachments(draft.markdown, draft.source);
  const filename = noteFilename(draft.filename);
  if (!plan.urls.length) {
    detail.textContent = t("No web images found in {filename}.", { filename: filename });
    button.textContent = t('Download .md');
    return async () => {
      downloadFile(markdownFile(draft.markdown), filename);
      await rememberClip(draft.source, draft.folder ?? '', draft.markdown).catch(() => {});
    };
  }
  detail.textContent = t("Allow access to image sites to bundle {filename} and its images. Unpack the ZIP into your Lode Notes project folder.", { filename: filename });
  button.textContent = t('Download ZIP');
  return async () => {
    const bundle = await useHostPermissions(
      plan.origins,
      t('Image site access was not granted. Use Download .md in the popup to keep the original links.'),
      () => {
        status.textContent = t('Downloading images…');
        return bundleAttachments(draft.markdown, draft.filename, draft.folder ?? '', plan);
      },
    );
    downloadFile(bundle.file, bundle.filename);
    await rememberClip(draft.source, draft.folder ?? '', draft.markdown).catch(() => {});
    status.textContent = t("ZIP ready: {attached} attached, {skipped} left as links.", { attached: bundle.attached, skipped: bundle.skipped });
  };
}

async function prepareSave(id: string) {
  document.title = t('Save to Lode Notes');
  title.textContent = document.title;
  const draft = await takeClipExport(id);
  if (!draft?.markdown.trim()) throw new Error(t('No draft to save. Open the clipper popup to try again.'));
  const filename = noteFilename(draft.filename);
  detail.textContent = draft.folder
    ? t('Save {filename} in {folder} inside your Lode Notes project.', { filename, folder: draft.folder })
    : t('Save {filename} in your Lode Notes project folder.', { filename });
  button.textContent = t('Save .md');
  const file = markdownFile(draft.markdown);
  return async () => {
    await saveProjectFile(file, filename);
    await rememberClip(draft.source, draft.folder ?? '', draft.markdown).catch(() => {});
    status.textContent = t('Check your browser’s downloads for the save status.');
  };
}

function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : t('Could not complete this action.');
}

async function load() {
  const params = new URLSearchParams(location.search);
  const site = params.get('site');
  const id = params.get('export');
  const save = params.get('save');
  if (!site && !id && !save) throw new Error(t('Open this page from the clipper popup.'));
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
