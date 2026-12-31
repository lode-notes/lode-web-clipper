import { t } from './i18n';
import { parse, stringify } from 'yaml';
import type { Draft } from './clip';
import { normalizeFolder, noteFilename } from './note-path';

export interface Template {
  id: string;
  name: string;
  rules: string;
  filename: string;
  folder: string;
  frontmatter: string;
  body: string;
}

export interface TemplateSet {
  version: 1;
  defaultId: string;
  templates: Template[];
}

export const defaultTemplate: Template = {
  id: 'default',
  name: 'Default',
  rules: '',
  filename: '{{title}}',
  folder: '{{folder}}',
  frontmatter: 'title: {{title}}\nsource: {{source}}\nauthor: {{author}}\nsite: {{site}}\npublished: {{published}}\ncaptured: {{captured}}',
  body: '{{content}}\n\n{{highlights}}',
};

export const defaultTemplates: TemplateSet = {
  version: 1,
  defaultId: defaultTemplate.id,
  templates: [defaultTemplate],
};

export const templateVariables = [
  'title', 'source', 'url', 'author', 'site', 'published', 'description', 'image',
  'captured', 'date', 'folder', 'content', 'highlights',
] as const;

const variable = /\{\{\s*(\w+)\s*\}\}/g;

function rules(template: Template) {
  return template.rules.split('\n').map((rule) => rule.trim()).filter(Boolean);
}

function matches(rule: string, url: string): boolean {
  if (rule.startsWith('/') && rule.endsWith('/')) return new RegExp(rule.slice(1, -1)).test(url);
  return url.startsWith(rule);
}

export function selectTemplate(set: TemplateSet, url: string, override?: string): Template {
  return set.templates.find(({ id }) => id === override)
    ?? set.templates.find((template) => rules(template).some((rule) => matches(rule, url)))
    ?? set.templates.find(({ id }) => id === set.defaultId)
    ?? defaultTemplate;
}

function frontmatterValues(source: string, expand: (value: string) => string): string {
  if (!source.trim()) return '';
  // Parse the template before substituting page text, so metadata cannot add YAML keys.
  const marker = `lode${crypto.randomUUID().replaceAll('-', '')}`;
  const masked = source.replace(variable, (_, name: string) => `${marker}${name}${marker}`);
  const value: unknown = parse(masked, { maxAliasCount: 0 });
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(t('Template frontmatter must be a YAML mapping, such as title: {{title}}.'));
  }
  const token = new RegExp(`${marker}(\\w+?)${marker}`, 'g');
  const unmask = (text: string) => expand(text.replace(token, '{{$1}}'));
  function substitute(node: unknown): unknown {
    if (typeof node === 'string') return unmask(node);
    if (Array.isArray(node)) return node.map(substitute);
    if (node && typeof node === 'object') {
      return Object.fromEntries(Object.entries(node).map(([key, item]) => [unmask(key), substitute(item)]));
    }
    return node;
  }
  const yaml = stringify(substitute(value), { lineWidth: 0 });
  return `---\n${yaml}---\n\n`;
}

export function renderTemplate(
  template: Template, capture: NonNullable<Draft['capture']>, folder: string, highlights: string,
): Draft {
  const { clip, captured } = capture;
  const values: Record<(typeof templateVariables)[number], string> = {
    description: '',
    image: '',
    ...clip.metadata,
    url: clip.metadata.source,
    captured,
    date: captured.slice(0, 10),
    folder,
    content: clip.content.trimEnd(),
    highlights: capture.includeHighlights ? highlights : '',
  };
  const expand = (text: string) => text.replace(variable, (token, name: string) =>
    Object.hasOwn(values, name) ? values[name as keyof typeof values] || '' : token,
  );
  let body = expand(template.body).replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd();
  if (['captions', 'sections', 'full-page'].includes(capture.mode) && !/\{\{\s*content\s*\}\}/.test(template.body)) {
    body = [body, values.content].filter(Boolean).join('\n\n');
  }
  if (values.highlights && !/\{\{\s*highlights\s*\}\}/.test(template.body)) {
    body = [body, values.highlights].filter(Boolean).join('\n\n');
  }
  return {
    source: clip.metadata.source,
    filename: noteFilename(expand(template.filename)).slice(0, -3),
    folder: normalizeFolder(expand(template.folder)),
    markdown: `${frontmatterValues(template.frontmatter, expand)}${body}${body ? '\n' : ''}`,
    capture: { ...capture, templateId: template.id },
  };
}

export function validateTemplates(value: unknown): TemplateSet {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
    || !('defaultId' in value) || typeof value.defaultId !== 'string'
    || !('templates' in value) || !Array.isArray(value.templates) || !value.templates.length) {
    throw new Error(t('Choose a Lode template JSON export (version 1).'));
  }
  const seen = new Set<string>();
  const templates = value.templates.map((template: unknown): Template => {
    if (!template || typeof template !== 'object'
      || !Object.keys(defaultTemplate).every((key) => typeof (template as Record<string, unknown>)[key] === 'string')) {
      throw new Error(t('Every template must include its ID, name, rules, filename, folder, frontmatter, and body.'));
    }
    const { id, name, rules: triggers, filename, folder, frontmatter, body } = template as Template;
    if (!id.trim() || !name.trim() || seen.has(id)) throw new Error(t('Templates need unique IDs and nonempty names.'));
    seen.add(id);
    const checked = { id, name, rules: triggers, filename, folder, frontmatter, body };
    try {
      for (const rule of rules(checked)) {
        if (!/^https?:\/\//i.test(rule) && !(rule.startsWith('/') && rule.endsWith('/') && rule.length > 2)) {
          throw new Error(t('Use HTTP(S) URL prefixes or /regular expressions/ for rules.'));
        }
        matches(rule, '');
      }
      frontmatterValues(frontmatter, (text) => text);
    } catch (error) {
      throw new Error(`${name}: ${error instanceof Error ? error.message : t('Invalid template.')}`);
    }
    return checked;
  });
  if (!seen.has(value.defaultId)) throw new Error(t('Choose an existing template as the default.'));
  return { version: 1, defaultId: value.defaultId, templates };
}
