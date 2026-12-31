import { t, initI18n } from '../lib/i18n';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { highlightPage, highlightsChanged, readHighlights, type HighlightResponse, type SavedHighlight } from '../lib/highlights';
import { PageText } from '../lib/quote-anchor';

const highlightName = 'lode-web-clipper';

export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    let page = highlightPage(location.href);
    let highlights: SavedHighlight[] = [];
    let revision = 0;
    let timer: number | undefined;

    function paint() {
      if (!CSS.highlights) return 0;
      CSS.highlights.delete(highlightName);
      if (!document.body || !highlights.length) return 0;
      const text = new PageText(document.body);
      const ranges = highlights.flatMap((highlight) => text.restore(highlight) ?? []);
      CSS.highlights.set(highlightName, new Highlight(...ranges));
      return ranges.length;
    }

    async function refresh() {
      const requested = ++revision;
      page = highlightPage(location.href);
      const records = await readHighlights(page);
      if (ctx.isInvalid || requested !== revision || page !== highlightPage(location.href)) return;
      highlights = records;
      return paint();
    }

    function update() {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        if (page !== highlightPage(location.href)) {
          highlights = [];
          paint();
          void refresh().catch(console.error);
        } else if (highlights.length) {
          paint();
        }
      }, 120);
    }

    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    window.navigation?.addEventListener('currententrychange', update);

    const onStorage: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && highlightsChanged(changes, highlightPage(location.href))) void refresh().catch(console.error);
    };
    browser.storage.onChanged.addListener(onStorage);
    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id !== browser.runtime.id || (message?.type !== 'highlight-selection' && message?.type !== 'highlight-restore')) return;
      void initI18n().then(() => {
        if (ctx.isInvalid) return;
        const current = highlightPage(location.href);
        if (message.type === 'highlight-restore') {
          void refresh().then((restored) => {
            respond({ page: highlightPage(location.href), restored } satisfies HighlightResponse);
          }).catch(() => {
            respond({ error: t('Could not load saved highlights for this page.') } satisfies HighlightResponse);
          });
          return;
        }
        const selection = window.getSelection();
        const anchor = document.body && selection?.rangeCount === 1 && !selection.isCollapsed
          ? new PageText(document.body).anchor(selection.getRangeAt(0))
          : undefined;
        respond(anchor ? { page: current, anchor } : { error: t('Select a passage of text on this page first.') });
      });
      return true;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => {
      observer.disconnect();
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
      window.navigation?.removeEventListener('currententrychange', update);
      window.clearTimeout(timer);
      CSS.highlights?.delete(highlightName);
      browser.storage.onChanged.removeListener(onStorage);
      browser.runtime.onMessage.removeListener(onMessage);
    });
    void refresh().catch(console.error);
  },
});
