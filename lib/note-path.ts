import { t } from './i18n';
const invalidPathCharacters = /[<>:"/\\|?*\p{Cc}#^]/gu;
const deviceName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;

export function noteFilename(value: string): string {
  let stem = value.trim().replace(/\.md$/i, '').replace(invalidPathCharacters, '-').trim();
  stem = Array.from(stem).slice(0, 100).join('').replace(/^\.+|[. ]+$/g, '');
  if (!stem.trim()) stem = 'Web clip';
  if (deviceName.test(stem)) stem = `_${stem}`;
  return `${stem}.md`;
}

export function normalizeFolder(value: string): string {
  const folder = value.trim().replaceAll('\\', '/').replace(/\/+$/, '');
  if (!folder && !value.trim()) return '';

  const invalid = folder.split('/').some((part) =>
    !part || part.startsWith('.') || /[. ]$/.test(part) || part !== part.trim()
    || part.replace(invalidPathCharacters, '') !== part || deviceName.test(part),
  );
  if (invalid) throw new Error(t('Enter a folder relative to the Lode Notes project, such as Inbox/Web.'));
  return folder;
}
