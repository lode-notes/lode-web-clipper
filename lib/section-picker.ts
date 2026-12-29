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
    host.setAttribute('data-lode-section-picker', '');
    host.style.cssText = 'all:initial;position:fixed;top:12px;right:12px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        section { max-width: min(340px, calc(100vw - 48px)); padding: 12px; border: 1px solid #9d8fc5;
          border-radius: 10px; background: #201b2d; color: #fff; font: 14px/1.4 system-ui;
          box-shadow: 0 4px 18px #0005; user-select: none; }
        p { margin: 0 0 8px; }
        button { font: inherit; margin: 2px; padding: 4px 8px; cursor: pointer; }
      </style>
      <section aria-label="Lode section picker">
        <p role="status"></p>
        <button type="button">Add selection</button>
        <button type="button" disabled>Undo</button>
        <button type="button" disabled>Done</button>
        <button type="button">Cancel</button>
      </section>`;
    const status = root.querySelector('p')!;
    const [add, undo, done, cancel] = Array.from(root.querySelectorAll('button'));
    const refresh = () => {
      status.textContent = sections.length
        ? `${sections.length} selected. Select another section or choose Done.`
        : 'Select text on the page, then choose Add selection.';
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
        status.textContent = 'Select some content on the page first.';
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
      status.textContent = 'Open Lode Web Clipper and choose Clip sections.';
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
