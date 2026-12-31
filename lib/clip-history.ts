import { t } from './i18n';
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';
import { storage } from 'wxt/utils/storage';
import { captureSettings } from './storage';

interface SavedClip {
  host: string;
  folder: string;
  tags: string[];
}

const history = storage.defineItem<SavedClip[]>('local:clipHistory', { fallback: [] });
const historyLock = 'clip-history';
const frontmatter = /^\uFEFF?---[ \t]*\r?\n((?:[^\r\n]*\r?\n)*?)---[ \t]*(?:\r?\n|$)/;

function readTags(value: unknown): string[] {
  const items = isSeq(value) ? value.items.map((item) => isScalar(item) ? item.value : undefined)
    : typeof value === 'string' ? value.split(/[,\s]+/) : [];
  return [...new Set(items.flatMap((item) => {
    const tag = typeof item === 'string' ? item.trim().replace(/^#/, '') : '';
    return tag && tag.length <= 80 && !/[,\s\p{Cc}]/u.test(tag) ? [tag] : [];
  }))];
}

function readFrontmatter(markdown: string) {
  const match = frontmatter.exec(markdown);
  const document = parseDocument(match?.[1] ?? '');
  return { match, document };
}

export function clipTags(markdown: string) {
  try {
    const { document } = readFrontmatter(markdown);
    return document.errors.length ? [] : readTags(document.get('tags'));
  } catch {
    return [];
  }
}

export function addClipTag(markdown: string, tag: string) {
  const { match, document } = readFrontmatter(markdown);
  if (document.errors.length || (document.contents && !isMap(document.contents))) {
    throw new Error(t('Fix the draft’s YAML frontmatter before adding a tag.'));
  }
  const current = document.get('tags');
  const tags = readTags(current);
  if (tags.includes(tag)) return markdown;
  if (current != null && typeof current !== 'string' && !isSeq(current)) {
    throw new Error(t('Use a YAML tag list or a plain tag string before adding a suggested tag.'));
  }
  if (isSeq(current)) {
    document.addIn(['tags'], tag);
  } else {
    document.set('tags', [...tags, tag]);
  }
  const body = markdown.slice(match?.[0].length ?? 0);
  return `---\n${document.toString({ lineWidth: 0 })}---\n${match ? '' : '\n'}${body}`;
}

function hostname(source: string) {
  return new URL(source).hostname;
}

export async function rememberClip(source: string, folder: string, markdown: string) {
  if (!source) return;
  await navigator.locks.request(historyLock, async () => {
    if (!(await captureSettings.getValue()).suggestions) return;
    const entry = { host: hostname(source), folder, tags: clipTags(markdown).slice(0, 24) };
    const previous = await history.getValue();
    await history.setValue([entry, ...previous].slice(0, 60));
  });
}

export function clearClipHistory() {
  return navigator.locks.request(historyLock, () => history.removeValue());
}

export async function suggestFromClips(source: string) {
  if (!(await captureSettings.getValue()).suggestions) return { folders: [], tags: [] };
  const host = hostname(source);
  const clips = await history.getValue();
  const rank = (values: (clip: SavedClip) => string[]) => {
    const scores = new Map<string, number>();
    clips.forEach((clip, index) => {
      for (const value of values(clip)) {
        const score = (clip.host === host ? 8 : 1) + 1 / (index + 1);
        scores.set(value, (scores.get(value) ?? 0) + score);
      }
    });
    return [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!).slice(0, 5);
  };
  return { folders: rank((clip) => [clip.folder]), tags: rank((clip) => clip.tags) };
}
