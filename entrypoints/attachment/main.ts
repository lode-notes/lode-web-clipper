import { t, initI18n, localize } from '../../lib/i18n';
import { pageMessages } from '../../lib/page-messages';
import { saveProjectFile, takeAttachment } from '../../lib/download';
import { hostPattern } from '../../lib/highlights';
import { useHostPermissions } from '../../lib/host-permissions';
import { noteFilename } from '../../lib/note-path';
import { screenshotEditor } from '../../lib/screenshot-editor';
import { captureSettings } from '../../lib/storage';
import '../../assets/shared.css';

await initI18n(true);
localize(document, pageMessages);

const filename = document.querySelector<HTMLInputElement>('#filename')!;
const save = document.querySelector<HTMLButtonElement>('#save')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : t('Could not save this attachment.');
}

async function checkPdf(file: Blob) {
  const header = await file.slice(0, 1024).text();
  if (!header.includes('%PDF-')) throw new Error(t('This source did not return a PDF. Choose a downloaded PDF file instead.'));
  return new Blob([file], { type: 'application/pdf' });
}

function choosePdf(source?: string) {
  let pdf: Blob | undefined;
  const file = document.querySelector<HTMLInputElement>('#pdf-file')!;
  const load = document.querySelector<HTMLButtonElement>('#load-pdf')!;
  document.getElementById('pdf-input')!.hidden = false;
  async function select(read: () => Promise<Blob>, name?: string) {
    load.disabled = file.disabled = save.disabled = true;
    pdf = undefined;
    status.textContent = t('Reading PDF…');
    try {
      pdf = await checkPdf(await read());
      if (name) filename.value = name.replace(/\.pdf$/i, '');
      status.textContent = t('PDF ready to save.');
    } catch (error) {
      report(error);
    } finally {
      load.disabled = file.disabled = false;
      save.disabled = !pdf;
    }
  }
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    if (selected) void select(async () => selected, selected.name);
  });
  if (source) {
    const url = new URL(source);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) {
      load.hidden = false;
      load.addEventListener('click', () => void select(() => useHostPermissions(
        [hostPattern(url)], t('Site access was declined. You can still choose a PDF file.'),
        async () => {
          const response = await fetch(url, {
            credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(45_000),
          });
          if (!response.ok) throw new Error(t('Could not read the tab’s PDF. Choose a downloaded PDF file instead.'));
          return response.blob();
        },
      )));
    }
  }
  return async () => {
    if (!pdf) throw new Error(t('Load or choose a PDF first.'));
    return pdf;
  };
}

async function load() {
  const id = new URLSearchParams(location.search).get('capture');
  const capture = id && await takeAttachment(id);
  if (!capture) throw new Error(t('Start an attachment capture from the clipper popup.'));
  const settings = await captureSettings.getValue();
  document.getElementById('destination')!.textContent = settings.attachmentFolder
    ? t('Save in {folder} inside your Lode Notes project.', { folder: settings.attachmentFolder })
    : t('Save in your Lode Notes project folder.');
  const isPdf = capture.kind === 'pdf';
  const extension = isPdf ? '.pdf' : '.png';
  const label = isPdf ? t('Save PDF attachment') : t('Markup screenshot');
  document.getElementById('title')!.textContent = label;
  document.title = label;
  filename.value = (capture.title || (isPdf ? 'Web PDF' : 'Screenshot')).replace(/\.(?:pdf|png)$/i, '');
  const getFile = capture.kind === 'pdf'
    ? choosePdf(capture.source) : await screenshotEditor(capture.image, settings.screenshotColor);
  save.disabled = isPdf;
  save.addEventListener('click', async () => {
    save.disabled = true;
    const inputs = document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('#pdf-input input, #pdf-input button');
    inputs.forEach((input) => { input.disabled = true; });
    try {
      const name = noteFilename(filename.value.replace(/\.(?:pdf|png)$/i, '')).slice(0, -3) + extension;
      const prompted = await saveProjectFile(await getFile(), name);
      status.textContent = prompted ? t('Check your browser’s downloads for the save status.')
        : settings.attachmentFolder
          ? t('Move the downloaded file to {folder} inside your Lode Notes project.', { folder: settings.attachmentFolder })
          : t('Move the downloaded file to your Lode Notes project folder.');
    } catch (error) {
      report(error);
    } finally {
      inputs.forEach((input) => { input.disabled = false; });
      save.disabled = false;
    }
  });
}

void load().catch(report);
