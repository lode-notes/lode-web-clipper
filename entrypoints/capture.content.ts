import { t, initI18n } from '../lib/i18n';
import Defuddle, { createMarkdownContent } from 'defuddle/full';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { pageCaptureModes, makeLinkClip, type CaptureRequest, type CaptureResponse } from '../lib/clip';
import { sectionPicker } from '../lib/section-picker';

function meta(...names: string[]): string {
  for (const name of names) {
    const value = document.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)
      ?.content.trim();
    if (value) return value;
  }
  return '';
}

function fragmentMarkdown(template: HTMLTemplateElement, url: string, keepHeading = false): string {
  template.content.querySelectorAll('script, style, noscript, template, iframe, input, button, select, textarea, [hidden], [aria-hidden="true"], [data-lode-section-picker]').forEach((element) => element.remove());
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
  if (!keepHeading) return createMarkdownContent(template.innerHTML, url);
  // Defuddle drops the leading H1 as an article title. These captures keep it in the body.
  const marker = `LodeHeading${crypto.randomUUID().replaceAll('-', '')}`;
  return createMarkdownContent(`<p>${marker}</p>${template.innerHTML}`, url).replace(marker, '').trimStart();
}

function selectionMarkdown(url: string, keepHeading = false): string {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return '';
  const template = document.createElement('template');
  for (let index = 0; index < selection.rangeCount; index += 1) {
    template.content.append(selection.getRangeAt(index).cloneContents());
  }
  return fragmentMarkdown(template, url, keepHeading);
}

function capture({ mode, includePageChrome }: CaptureRequest): CaptureResponse {
  const url = location.href;
  const clip = makeLinkClip(url, meta('og:title', 'twitter:title') || document.title);
  clip.metadata.author = meta('author', 'article:author');
  clip.metadata.site = meta('og:site_name') || clip.metadata.site;
  clip.metadata.published = meta('article:published_time', 'datePublished', 'date');
  clip.metadata.description = meta('og:description', 'description', 'twitter:description');
  clip.metadata.image = meta('og:image', 'twitter:image');

  if (mode === 'link') return { clip };

  if (mode === 'full-page') {
    const template = document.createElement('template');
    if (document.body) template.innerHTML = document.body.innerHTML;
    if (includePageChrome === false) {
      template.content.querySelectorAll('header, footer, nav, [role="navigation"]').forEach((element) => {
        if (!element.closest('article, main, [role="main"]')) element.remove();
      });
    }
    clip.content = fragmentMarkdown(template, url, true);
    return clip.content.trim() ? { clip } : { error: t('No page content found. Try Link only.') };
  }

  if (mode === 'selection') {
    clip.content = selectionMarkdown(url);
    if (!clip.content.trim()) return { error: t('Select some content on the page first.') };
    return { clip };
  }

  const result = new Defuddle(document, { url, markdown: true, useAsync: false }).parse();
  if (!result.content.trim()) return { error: t('No article found. Try Selection or Link only.') };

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
    const picker = sectionPicker(() => selectionMarkdown(location.href, true));
    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id !== browser.runtime.id) return;
      if (!['sections-status', 'sections-clear', 'sections-pick', 'capture'].includes(message?.type)) return;
      void initI18n().then(() => {
        if (ctx.isInvalid) return;
        try {
          if (message?.type === 'sections-status') {
            respond({ ready: Boolean(picker.content()) });
          } else if (message?.type === 'sections-clear' && message.page === location.href) {
            picker.clear();
            respond({ cleared: true });
          } else if (message?.type === 'sections-pick' && message.page === location.href) {
            const content = picker.content();
            if (content) {
              const result = capture({ type: 'capture', mode: 'link' });
              if ('clip' in result) result.clip.content = content;
              respond(result);
            } else {
              picker.start();
              respond({ picking: true });
            }
          } else if (message?.type === 'capture' && pageCaptureModes.includes(message.mode)) {
            respond(capture(message as CaptureRequest));
          }
        } catch {
          respond({ error: t('Could not extract this page. Try Link only.') } satisfies CaptureResponse);
        }
      });
      return true;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => {
      picker.clear();
      browser.runtime.onMessage.removeListener(onMessage);
    });
  },
});
