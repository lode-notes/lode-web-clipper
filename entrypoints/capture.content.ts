import Defuddle, { createMarkdownContent } from 'defuddle/full';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { pageCaptureModes, makeLinkClip, type CaptureRequest, type CaptureResponse } from '../lib/clip';

function meta(...names: string[]): string {
  for (const name of names) {
    const value = document.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)
      ?.content.trim();
    if (value) return value;
  }
  return '';
}

function selectionMarkdown(url: string): string {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return '';

  const template = document.createElement('template');
  for (let index = 0; index < selection.rangeCount; index += 1) {
    template.content.append(selection.getRangeAt(index).cloneContents());
  }
  for (const element of template.content.querySelectorAll('a[href], img[src]')) {
    const attribute = element.localName === 'a' ? 'href' : 'src';
    try {
      element.setAttribute(attribute, new URL(element.getAttribute(attribute)!, document.baseURI).href);
    } catch {
      element.removeAttribute(attribute);
    }
  }
  // Defuddle prefers srcset over src. The fragment's src is already absolute.
  template.content.querySelectorAll('[srcset]').forEach((element) => element.removeAttribute('srcset'));
  return createMarkdownContent(template.innerHTML, url);
}

function capture(mode: CaptureRequest['mode']): CaptureResponse {
  const url = location.href;
  const clip = makeLinkClip(url, meta('og:title', 'twitter:title') || document.title);
  clip.metadata.author = meta('author', 'article:author');
  clip.metadata.site = meta('og:site_name') || clip.metadata.site;
  clip.metadata.published = meta('article:published_time', 'datePublished', 'date');
  clip.metadata.description = meta('og:description', 'description', 'twitter:description');
  clip.metadata.image = meta('og:image', 'twitter:image');

  if (mode === 'link') return { clip };

  if (mode === 'selection') {
    clip.content = selectionMarkdown(url);
    if (!clip.content.trim()) return { error: 'Select some content on the page first.' };
    return { clip };
  }

  const result = new Defuddle(document, { url, markdown: true, useAsync: false }).parse();
  if (!result.content.trim()) return { error: 'No article found. Try Selection or Link only.' };

  clip.metadata.title = result.title?.trim() || clip.metadata.title;
  clip.metadata.author = result.author?.trim() || clip.metadata.author;
  clip.metadata.site = result.site?.trim() || clip.metadata.site;
  clip.metadata.published = result.published?.trim() || clip.metadata.published;
  clip.metadata.description = result.description?.trim() || clip.metadata.description;
  clip.metadata.image = result.image?.trim() || clip.metadata.image;
  clip.content = result.content;
  return { clip };
}

export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      const request = message as CaptureRequest | undefined;
      if (sender.id !== browser.runtime.id || request?.type !== 'capture'
        || !pageCaptureModes.includes(request.mode)) return;
      try {
        respond(capture(request.mode));
      } catch {
        respond({ error: 'Could not extract this page. Try Link only.' } satisfies CaptureResponse);
      }
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));
  },
});
