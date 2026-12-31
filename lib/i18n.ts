import { browser } from 'wxt/browser';

const catalogs = import.meta.glob<Record<string, string>>('./locales/*.json', { eager: true, import: 'default' });
export const interfaceLanguages = [
  ['en', 'English'], ['ar', 'العربية'], ['bn', 'বাংলা'], ['de', 'Deutsch'],
  ['es', 'Español'], ['fr', 'Français'], ['hi', 'हिन्दी'], ['id', 'Bahasa Indonesia'],
  ['it', 'Italiano'], ['ja', '日本語'], ['ko', '한국어'], ['nl', 'Nederlands'],
  ['pl', 'Polski'], ['pt', 'Português'], ['ru', 'Русский'], ['th', 'ไทย'],
  ['uk', 'Українська'], ['vi', 'Tiếng Việt'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'],
] as const;
export const languagePreferenceKey = 'interface-language';
let current = 'en';
let preference = 'system';

export function documentLanguage() { return current; }

export function resolveLanguage(value: string, languages: readonly string[]) {
  const supported = (code: string) => interfaceLanguages.some(([id]) => id === code);
  if (supported(value)) return value;
  for (const tag of languages) {
    try {
      const locale = new Intl.Locale(tag);
      const code = locale.language === 'zh'
        ? locale.maximize().script === 'Hant' ? 'zh-TW' : 'zh-CN' : locale.language;
      if (supported(code)) return code;
    } catch { /* Ignore malformed browser language tags. */ }
  }
  return 'en';
}

export function t(source: string, values?: Record<string, string | number>) {
  const messages = catalogs[`./locales/${current}.json`] ?? {};
  const message = Object.hasOwn(messages, source) ? messages[source]! : source;
  return message.replace(/\{([a-zA-Z]\w*)\}/g, (placeholder, name: string) => {
    if (!values || !Object.hasOwn(values, name)) return placeholder;
    return current === 'ar' ? `\u2068${values[name]}\u2069` : String(values[name]);
  });
}

// Content scripts must not change the host page's language or direction.
export async function initI18n(extensionPage = false) {
  const saved = await browser.storage.local.get(languagePreferenceKey).catch(() => ({}));
  const value = (saved as Record<string, unknown>)[languagePreferenceKey];
  preference = typeof value === 'string' && interfaceLanguages.some(([code]) => code === value) ? value : 'system';
  current = resolveLanguage(preference, navigator.languages);
  if (extensionPage) {
    document.documentElement.lang = current;
    document.documentElement.dir = current === 'ar' ? 'rtl' : 'ltr';
  }
}

export function localize(root: ParentNode, messages: Record<string, () => string>) {
  for (const element of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const message = messages[element.dataset.i18n!];
    if (message) element.textContent = message();
  }
  for (const attribute of ['title', 'placeholder', 'aria-label']) {
    for (const element of root.querySelectorAll<HTMLElement>(`[data-i18n-${attribute}]`)) {
      const message = messages[element.getAttribute(`data-i18n-${attribute}`)!];
      if (message) element.setAttribute(attribute, message());
    }
  }
}

export function setupLanguageSetting() {
  const select = document.querySelector<HTMLSelectElement>('#interface-language');
  if (!select) return;
  select.replaceChildren(new Option(t('System language'), 'system'),
    ...interfaceLanguages.map(([code, name]) => new Option(name, code)));
  select.value = preference;
  select.addEventListener('change', async () => {
    select.disabled = true;
    try {
      await browser.storage.local.set({ [languagePreferenceKey]: select.value });
      location.reload();
    } catch {
      select.disabled = false;
      document.querySelector('#language-status')!.textContent = t('Could not save language settings.');
    }
  });
}
