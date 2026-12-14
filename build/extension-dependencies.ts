import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

const require = createRequire(import.meta.url);
const defuddlePath = require.resolve('defuddle/full').replaceAll('\\', '/');
const entityDecoder = require.resolve('decode-named-character-reference');

// These patches target the versions in package-lock.json. Fail on a mismatch
// so a dependency update cannot silently reintroduce a removed HTML sink.
function replaceOnce(code: string, original: string, replacement: string, name: string) {
  const start = code.indexOf(original);
  if (start === -1 || start !== code.lastIndexOf(original)) {
    throw new Error(`Could not apply the ${name} extension build patch. Check the dependency version.`);
  }
  return code.replace(original, () => replacement);
}

export function extensionDependencies(): Plugin {
  return {
    name: 'extension-dependencies',
    enforce: 'pre',
    config: () => ({
      resolve: {
        // The package also ships a data-only decoder that needs no DOM.
        alias: [{ find: 'decode-named-character-reference', replacement: entityDecoder }],
      },
    }),
    transform(code, id) {
      if (id === defuddlePath) {
        code = replaceOnce(
          code,
          'e.decodeHTMLEntities=function(t,e){const r=t.createElement("textarea");return r.innerHTML=e,r.value}',
          `e.decodeHTMLEntities=function(doc,text){
            const textarea = doc.createElement('textarea');
            const range = doc.createRange();
            range.selectNodeContents(textarea);
            return range.createContextualFragment(text).textContent;
          }`,
          'Defuddle entity decoder',
        );
        // Parse in the template's inert document, preserving HTML fragment
        // context. Unlike template.innerHTML, Range can create runnable scripts.
        return replaceOnce(
          code,
          'e.parseHTML=function(t,e){if(!e)return t.createDocumentFragment();const r=t.createElement("template");if(r.innerHTML=e,r.content)return r.content;const n=t.createElement("div");n.innerHTML=e;const o=t.createDocumentFragment();for(;n.firstChild;)o.appendChild(n.firstChild);return o}',
          `e.parseHTML=function(doc,html){
            if (!html) return doc.createDocumentFragment();
            const inert = doc.createElement('template').content.ownerDocument;
            const range = inert.createRange();
            range.selectNodeContents(inert.createElement('template'));
            const fragment = range.createContextualFragment(html);
            for (const script of fragment.querySelectorAll('script')) {
              if (!script.matches('script[type^="math/" i]') || script.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
                script.remove();
              }
            }
            return fragment;
          }`,
          'Defuddle HTML fragment parser',
        );
      }

      if (id.endsWith('/mdast-util-from-markdown/lib/index.js')) {
        // This is micromark's tokenizer, not the browser's document. Name the
        // token stream explicitly so the operation is clear to static analysis.
        return replaceOnce(
          code,
          'return compiler(options)(postprocess(parse(options).document().write(preprocess()(value, encoding, true))));',
          `const {write: tokenize} = parse(options).document();
          const chunks = preprocess()(value, encoding, true);
          return compiler(options)(postprocess(tokenize(chunks)));`,
          'micromark tokenizer',
        );
      }
    },
  };
}
