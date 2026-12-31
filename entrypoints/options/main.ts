import { t, initI18n, localize, setupLanguageSetting } from '../../lib/i18n';
import { pageMessages } from '../../lib/page-messages';
import { makeLinkClip, type Draft } from '../../lib/clip';
import { clearClipHistory } from '../../lib/clip-history';
import { downloadFile } from '../../lib/download';
import { formatHighlights, highlightPage, readHighlights } from '../../lib/highlights';
import { normalizeFolder } from '../../lib/note-path';
import { captureSettings, clipTemplates, destination, latestDraft } from '../../lib/storage';
import { defaultTemplate, defaultTemplates, renderTemplate, templateVariables, validateTemplates } from '../../lib/templates';
import '../../assets/shared.css';

await initI18n(true);
localize(document, pageMessages);
setupLanguageSetting();

const form = document.querySelector<HTMLFormElement>('#destination')!;
const fields = document.querySelector<HTMLFieldSetElement>('#destination-fields')!;
const folder = document.querySelector<HTMLInputElement>('#folder')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const captureForm = document.querySelector<HTMLFormElement>('#capture-settings')!;
const captureFields = document.querySelector<HTMLFieldSetElement>('#capture-settings-fields')!;
const captureStatus = document.querySelector<HTMLParagraphElement>('#capture-settings-status')!;
const pageChrome = document.querySelector<HTMLInputElement>('#page-chrome')!;
const attachmentFolder = document.querySelector<HTMLInputElement>('#attachment-folder')!;
const screenshotColor = document.querySelector<HTMLInputElement>('#screenshot-color')!;
const clipSuggestions = document.querySelector<HTMLInputElement>('#clip-suggestions')!;
const templateForm = document.querySelector<HTMLFormElement>('#templates')!;
const templateFields = document.querySelector<HTMLFieldSetElement>('#template-fields')!;
const templateList = document.querySelector<HTMLSelectElement>('#template-list')!;
const defaultChoice = document.querySelector<HTMLSelectElement>('#default-template')!;
const templateStatus = document.querySelector<HTMLParagraphElement>('#template-status')!;
const importFile = document.querySelector<HTMLInputElement>('#template-file')!;
const moveUp = document.querySelector<HTMLButtonElement>('#template-up')!;
const moveDown = document.querySelector<HTMLButtonElement>('#template-down')!;
const remove = document.querySelector<HTMLButtonElement>('#template-remove')!;
const previewPath = document.querySelector<HTMLParagraphElement>('#preview-path')!;
const previewMarkdown = document.querySelector<HTMLPreElement>('#preview-markdown')!;
const controls = {
  name: document.querySelector<HTMLInputElement>('#template-name')!,
  rules: document.querySelector<HTMLTextAreaElement>('#template-rules')!,
  filename: document.querySelector<HTMLInputElement>('#template-filename')!,
  folder: document.querySelector<HTMLInputElement>('#template-folder')!,
  frontmatter: document.querySelector<HTMLTextAreaElement>('#template-frontmatter')!,
  body: document.querySelector<HTMLTextAreaElement>('#template-body')!,
};

let templates = structuredClone(defaultTemplates);
let selected = 0;
const sample = makeLinkClip('https://example.com/article', 'Example article');
sample.content = '## Example heading\n\nAn example paragraph from a clipped page.';
sample.metadata.author = 'Example author';
let capture: NonNullable<Draft['capture']> = {
  clip: sample,
  mode: 'article',
  captured: new Date().toISOString(),
  templateId: '',
  includeHighlights: true,
};
let previewHighlights = '## Highlights\n\n> An example saved quote.';

document.querySelector('#template-variables')!.textContent =
  templateVariables.map((name) => `{{${name}}}`).join(' · ');

async function load() {
  try {
    const saved = await destination.getValue();
    folder.value = saved.folder;
    fields.disabled = false;
  } catch {
    status.textContent = t('Could not load settings. Reload this page to try again.');
  }
}

async function save() {
  fields.disabled = true;
  try {
    const settings = { folder: normalizeFolder(folder.value) };
    await destination.setValue(settings);
    folder.value = settings.folder;
    status.textContent = t('Settings saved.');
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : t('Could not save settings.');
  } finally {
    fields.disabled = false;
  }
}

void captureSettings.getValue().then((settings) => {
  pageChrome.checked = settings.includePageChrome;
  attachmentFolder.value = settings.attachmentFolder;
  screenshotColor.value = settings.screenshotColor;
  clipSuggestions.checked = settings.suggestions;
  captureFields.disabled = false;
}).catch(() => { captureStatus.textContent = t('Could not load capture settings.'); });

async function updateCaptureSettings(action: () => Promise<void>, message: string) {
  captureFields.disabled = true;
  try {
    await action();
    captureStatus.textContent = message;
  } catch (error) {
    captureStatus.textContent = error instanceof Error ? error.message : t('Could not update capture settings.');
  } finally {
    captureFields.disabled = false;
  }
}

captureForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void updateCaptureSettings(async () => {
    const normalized = normalizeFolder(attachmentFolder.value);
    await captureSettings.setValue({
      includePageChrome: pageChrome.checked,
      attachmentFolder: normalized,
      screenshotColor: screenshotColor.value,
      suggestions: clipSuggestions.checked,
    });
    attachmentFolder.value = normalized;
  }, t('Capture settings saved.'));
});
document.getElementById('clear-history')!.addEventListener('click', () => {
  void updateCaptureSettings(clearClipHistory, t('Clip history cleared.'));
});

function refreshPreview() {
  try {
    const draft = renderTemplate(templates.templates[selected]!, capture, normalizeFolder(folder.value), previewHighlights);
    previewPath.textContent = [draft.folder, `${draft.filename}.md`].filter(Boolean).join('/');
    previewMarkdown.textContent = draft.markdown;
  } catch (error) {
    previewPath.textContent = error instanceof Error ? error.message : t('Could not render this template.');
    previewMarkdown.textContent = '';
  }
}

function refreshChoices() {
  templateList.replaceChildren(...templates.templates.map(({ id, name }) => new Option(name || t('Untitled'), id)));
  defaultChoice.replaceChildren(...templates.templates.map(({ id, name }) => new Option(name || t('Untitled'), id)));
  templateList.selectedIndex = selected;
  defaultChoice.value = templates.defaultId;
  moveUp.disabled = selected === 0;
  moveDown.disabled = selected === templates.templates.length - 1;
  remove.disabled = templates.templates.length === 1;
}

function showTemplate() {
  refreshChoices();
  const template = templates.templates[selected]!;
  for (const [key, field] of Object.entries(controls)) field.value = template[key as keyof typeof controls];
  refreshPreview();
}

function reportTemplate(error: unknown) {
  templateStatus.textContent = error instanceof Error ? error.message : t('Could not update templates.');
}

async function loadTemplates() {
  try {
    const [saved, draft] = await Promise.all([clipTemplates.getValue(), latestDraft.getValue()]);
    templates = saved;
    selected = Math.max(0, templates.templates.findIndex(({ id }) => id === templates.defaultId));
    if (draft?.capture) {
      capture = { ...draft.capture, includeHighlights: true };
      previewHighlights = formatHighlights(await readHighlights(highlightPage(draft.source)));
    }
    document.querySelector('#preview-source')!.textContent = t("Preview source: {source}", { source: capture.clip.metadata.source });
    showTemplate();
    templateFields.disabled = false;
  } catch (error) {
    reportTemplate(error);
  }
}

for (const [key, field] of Object.entries(controls)) {
  field.addEventListener('input', () => {
    templates.templates[selected]![key as keyof typeof controls] = field.value;
    if (key === 'name') refreshChoices();
    refreshPreview();
  });
}
folder.addEventListener('input', refreshPreview);
templateList.addEventListener('change', () => {
  selected = templateList.selectedIndex;
  showTemplate();
});
defaultChoice.addEventListener('change', () => { templates.defaultId = defaultChoice.value; });
document.getElementById('template-add')!.addEventListener('click', () => {
  templates.templates.push({ ...defaultTemplate, id: crypto.randomUUID(), name: t('New template') });
  selected = templates.templates.length - 1;
  showTemplate();
  controls.name.focus();
});
function moveTemplate(offset: number) {
  const [template] = templates.templates.splice(selected, 1);
  selected += offset;
  templates.templates.splice(selected, 0, template!);
  showTemplate();
}
moveUp.addEventListener('click', () => moveTemplate(-1));
moveDown.addEventListener('click', () => moveTemplate(1));
remove.addEventListener('click', () => {
  const [removed] = templates.templates.splice(selected, 1);
  selected = Math.min(selected, templates.templates.length - 1);
  if (removed?.id === templates.defaultId) templates.defaultId = templates.templates[selected]!.id;
  showTemplate();
});

templateForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void (async () => {
    templateFields.disabled = true;
    try {
      templates = validateTemplates(templates);
      await clipTemplates.setValue(templates);
      templateStatus.textContent = t('Templates saved.');
    } catch (error) {
      reportTemplate(error);
    } finally {
      templateFields.disabled = false;
    }
  })();
});
document.getElementById('template-export')!.addEventListener('click', () => {
  try {
    const json = JSON.stringify(validateTemplates(templates), null, 2);
    downloadFile(new Blob([`${json}\n`], { type: 'application/json' }), 'lode-templates.json');
    templateStatus.textContent = t('Templates exported.');
  } catch (error) {
    reportTemplate(error);
  }
});
document.getElementById('template-import')!.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', () => {
  const file = importFile.files?.[0];
  importFile.value = '';
  if (!file) return;
  void (async () => {
    templateFields.disabled = true;
    try {
      templates = validateTemplates(JSON.parse(await file.text()));
      selected = templates.templates.findIndex(({ id }) => id === templates.defaultId);
      showTemplate();
    templateStatus.textContent = t('Templates imported for review. Save to apply.');
    } catch (error) {
      reportTemplate(error);
    } finally {
      templateFields.disabled = false;
    }
  })();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void save();
});
void Promise.all([load(), loadTemplates()]).then(refreshPreview);
