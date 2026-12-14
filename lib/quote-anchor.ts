import type { QuoteAnchor } from './highlights';

interface TextSpan {
  node: Text;
  start: number;
  end: number;
}

const contextLength = 64;
const ignored = 'script, style, noscript, template, textarea, select, [hidden]';
const blocks = 'address, article, aside, blockquote, dd, div, dl, dt, fieldset, figcaption, footer, form, h1, h2, h3, h4, h5, h6, header, li, main, nav, p, pre, section, td, th';

export class PageText {
  private spans: TextSpan[] = [];
  private offsets: number[] = [];
  private text: string;

  constructor(body: HTMLElement) {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const pieces: string[] = [];
    let offset = 0;
    let block: Element | null | undefined;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (!node.length || node.parentElement?.closest(ignored)) continue;
      const container = node.parentElement?.closest(blocks);
      if (offset && block !== container) {
        pieces.push(' ');
        offset += 1;
      }
      block = container;
      this.spans.push({ node, start: offset, end: offset + node.length });
      pieces.push(node.data);
      offset += node.length;
    }
    const raw = pieces.join('');
    this.text = raw.replace(/\s+|\S+/gu, (chunk, start: number) => {
      if (/^\s/u.test(chunk)) {
        this.offsets.push(start);
        return ' ';
      }
      for (let index = 0; index < chunk.length; index += 1) this.offsets.push(start + index);
      return chunk;
    });
    this.offsets.push(raw.length);
  }

  anchor(range: Range): QuoteAnchor | undefined {
    const selected = this.spans.filter(({ node }) => range.intersectsNode(node));
    const first = selected[0];
    const last = selected[selected.length - 1];
    if (!first || !last) return;
    const start = first.start + (first.node === range.startContainer ? range.startOffset : 0);
    const end = last.node === range.endContainer ? last.start + range.endOffset : last.end;
    const from = this.offsets.findIndex((offset) => offset >= start);
    const to = this.offsets.findIndex((offset) => offset >= end);
    const exact = this.text.slice(from, to).trim();
    if (!exact) return;
    const match = this.text.indexOf(exact, from);
    return {
      exact,
      prefix: this.text.slice(Math.max(0, match - contextLength), match),
      suffix: this.text.slice(match + exact.length, match + exact.length + contextLength),
    };
  }

  restore({ exact, prefix, suffix }: QuoteAnchor): Range | undefined {
    if (!exact) return;
    let bestOffset = -1;
    let bestScore = -1;
    let tied = false;
    for (let offset = this.text.indexOf(exact); offset !== -1; offset = this.text.indexOf(exact, offset + 1)) {
      const end = offset + exact.length;
      let before = 0;
      let after = 0;
      while (before < prefix.length && prefix.at(-1 - before) === this.text[offset - 1 - before]) before += 1;
      while (after < suffix.length && suffix[after] === this.text[end + after]) after += 1;
      const score = before + after;
      if (score === bestScore) tied = true;
      if (score > bestScore) {
        bestOffset = offset;
        bestScore = score;
        tied = false;
      }
    }
    if (bestOffset < 0 || tied) return;
    const start = this.offsets[bestOffset];
    const lastOffset = this.offsets[bestOffset + exact.length - 1];
    if (start === undefined || lastOffset === undefined) return;
    const end = lastOffset + 1;
    const first = this.spans.find((span) => span.end > start);
    const last = this.spans.find((span) => span.end >= end);
    if (!first || !last) return;
    const range = document.createRange();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    return range;
  }
}
