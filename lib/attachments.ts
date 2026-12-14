import { strToU8, zipSync } from 'fflate';
import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Definition } from 'mdast';
import { hostPattern } from './highlights';
import { normalizeFolder, noteFilename } from './note-path';

interface Image {
  start: number;
  end: number;
  url: URL;
  alt: string;
  title?: string | null;
}

const formats = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/gif', 'gif'], ['image/webp', 'webp'],
  ['image/avif', 'avif'], ['image/bmp', 'bmp'], ['image/x-icon', 'ico'], ['image/vnd.microsoft.icon', 'ico'],
]);
const maxImages = 24;
const maxImageBytes = 8 * 1024 * 1024;
const maxTotalBytes = 32 * 1024 * 1024;

export function planAttachments(markdown: string, source: string) {
  // YAML may contain Markdown-looking property values but is not part of the body.
  const frontmatter = /^(?:\uFEFF)?---[ \t]*\r?\n(?:[^\r\n]*\r?\n)*?---[ \t]*(?:\r?\n|$)/.exec(markdown);
  const offset = frontmatter?.[0].length ?? 0;
  const tree = fromMarkdown(markdown.slice(offset));
  const definitions = new Map<string, Definition>();
  const images: Image[] = [];
  function walk(node: (typeof tree)['children'][number] | (typeof tree)) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
    if ('children' in node) node.children.forEach(walk);
  }
  function findImages(node: Parameters<typeof walk>[0]) {
    if (node.type === 'image' || node.type === 'imageReference') {
      const link = node.type === 'image' ? node : definitions.get(node.identifier);
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (!link || start === undefined || end === undefined) return;
      try {
        const url = new URL(link.url, source);
        if (!/^https?:$/.test(url.protocol) || url.username || url.password) return;
        images.push({ start: offset + start, end: offset + end, url, alt: node.alt ?? '', title: link.title });
      } catch {
        // Keep invalid or unsupported image destinations as written.
      }
    }
    if ('children' in node) node.children.forEach(findImages);
  }
  walk(tree);
  findImages(tree);
  const urls = [...new Map(images.map(({ url }) => [url.href, url])).values()].slice(0, maxImages);
  return { images, urls, origins: [...new Set(urls.map(hostPattern))] };
}

async function fetchImage(url: URL, remaining: number) {
  const limit = Math.min(remaining, maxImageBytes);
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8_000),
  });
  const type = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  const extension = formats.get(type);
  if (!response.ok || !extension || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return;
    }
    chunks.push(value);
  }
  if (!size) return;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const name = Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { bytes, path: `attachments/${name}.${extension}` };
}

export async function bundleAttachments(
  markdown: string, filename: string, folder: string, plan: ReturnType<typeof planAttachments>,
) {
  const note = noteFilename(filename);
  const directory = normalizeFolder(folder);
  const base = directory ? `${directory}/` : '';
  const files: Record<string, Uint8Array> = Object.create(null);
  const saved = new Map<string, string>();
  let bytesSaved = 0;
  for (let start = 0; start < plan.urls.length && bytesSaved < maxTotalBytes; start += 4) {
    const urls = plan.urls.slice(start, start + 4);
    const images = await Promise.all(urls.map((url) => fetchImage(url, maxTotalBytes - bytesSaved).catch(() => undefined)));
    for (const [index, image] of images.entries()) {
      if (!image) continue;
      const path = base + image.path;
      if (!files[path]) {
        if (bytesSaved + image.bytes.length > maxTotalBytes) continue;
        files[path] = image.bytes;
        bytesSaved += image.bytes.length;
      }
      saved.set(urls[index]!.href, image.path);
    }
  }
  let rewritten = '';
  let cursor = 0;
  for (const image of plan.images) {
    const path = saved.get(image.url.href);
    if (!path) continue;
    const alt = image.alt.replace(/[\\[\]]/g, '\\$&');
    const title = image.title ? ` "${image.title.replace(/[\\"]/g, '\\$&')}"` : '';
    rewritten += `${markdown.slice(cursor, image.start)}![${alt}](${path}${title})`;
    cursor = image.end;
  }
  files[base + note] = strToU8(rewritten + markdown.slice(cursor));
  const archive = zipSync(files, { level: 0 });
  return {
    file: new Blob([Uint8Array.from(archive)], { type: 'application/zip' }),
    filename: `${note.slice(0, -3)}.zip`,
    attached: saved.size,
    skipped: new Set(plan.images.filter(({ url }) => !saved.has(url.href)).map(({ url }) => url.href)).size,
  };
}
