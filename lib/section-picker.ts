import { t, documentLanguage } from './i18n';
export function sectionPicker(readSelection: () => string) {
  let host: HTMLElement | undefined;
  let page = '';
  let ready = false;
  const sections: string[] = [];

  function clear() {
    host?.remove();
    host = undefined;
    ready = false;
    sections.length = 0;
  }

  function start() {
    if (host?.isConnected && page === location.href) return;
    clear();
    page = location.href;
    host = document.createElement('aside');
    // Keep the toolbar independent of the source page's language.
    host.lang = documentLanguage();
    host.dir = host.lang === 'ar' ? 'rtl' : 'ltr';
    host.setAttribute('data-lode-section-picker', '');
    host.style.cssText = 'all:initial;position:fixed;top:12px;right:12px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        section { max-width: min(340px, calc(100vw - 48px)); padding: 12px; border: 1px solid #363636;
          border-radius: 8px; background: #1e1e1e; color: #dedede; font: 14px/1.4 system-ui;
          box-shadow: 0 8px 24px #0006; user-select: none; }
        p { margin: 0 0 8px; }
        button { font: 600 13px/1.4 system-ui; margin: 2px; padding: 6px 10px; cursor: pointer;
          color: inherit; background: #2b2b2b; border: 1px solid #363636; border-radius: 6px; }
        button:enabled:hover { background: #303030; border-color: #66b58a; }
        button:focus-visible { outline: 2px solid #66b58a; outline-offset: 2px; }
        button:disabled { opacity: .55; cursor: default; }
      </style>
      <section>
        <p role="status"></p>
        <button type="button"></button>
        <button type="button" disabled></button>
        <button type="button" disabled></button>
        <button type="button"></button>
      </section>`;
    const status = root.querySelector('p')!;
    const [add, undo, done, cancel] = Array.from(root.querySelectorAll('button'));
    root.querySelector('section')!.setAttribute('aria-label', t('Lode section picker'));
    add!.textContent = t('Add selection');
    undo!.textContent = t('Undo');
    done!.textContent = t('Done');
    cancel!.textContent = t('Cancel');
    const refresh = () => {
      status.textContent = sections.length
        ? t("{length} selected. Select another section or choose Done.", { length: sections.length })
        : t('Select text on the page, then choose Add selection.');
      undo!.disabled = done!.disabled = !sections.length;
    };
    // Clicking the toolbar must leave the page selection in place.
    let pointerSelection = '';
    add!.addEventListener('pointerdown', () => { pointerSelection = readSelection().trim(); });
    add!.addEventListener('pointercancel', () => { pointerSelection = ''; });
    add!.addEventListener('mousedown', (event) => event.preventDefault());
    add!.addEventListener('click', (event) => {
      if (page !== location.href) return clear();
      const selection = (event.detail && pointerSelection) || readSelection().trim();
      pointerSelection = '';
      if (!selection) {
        status.textContent = t('Select some content on the page first.');
        return;
      }
      sections.push(selection);
      window.getSelection()?.removeAllRanges();
      refresh();
    });
    undo!.addEventListener('click', () => { sections.pop(); refresh(); });
    done!.addEventListener('click', () => {
      if (page !== location.href) return clear();
      ready = true;
      status.textContent = t('Open Lode Web Clipper and choose Clip sections.');
      for (const button of [add, undo, done]) button!.hidden = true;
    });
    cancel!.addEventListener('click', clear);
    refresh();
    document.documentElement.append(host);
  }

  function content() {
    if (page !== location.href) clear();
    return ready ? sections.join('\n\n---\n\n') : '';
  }

  return { start, content, clear };
}
