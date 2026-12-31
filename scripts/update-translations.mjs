import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

export function extractMessages() {
  const messages = new Set();
  for (const directory of ['lib', 'entrypoints']) {
    for (const name of readdirSync(directory, { recursive: true }).filter(name => name.endsWith('.ts'))) {
      const file = join(directory, name);
      const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      function visit(node) {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
          const source = node.arguments[0];
          if (!source || !ts.isStringLiteral(source) || !source.text.trim()) throw new Error(`${file}: t() requires a complete English literal.`);
          messages.add(source.text);
        }
        ts.forEachChild(node, visit);
      }
      visit(ast);
    }
  }
  return [...messages].sort();
}

export function placeholders(text) {
  return (text.match(/\{[a-zA-Z]\w*\}/g) ?? []).sort().join(' ');
}
export function validTranslation(source, value) {
  return typeof value === 'string' && !!value.trim() && placeholders(source) === placeholders(value);
}

async function translate(messages, locale) {
  const key = process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY;
  if (!key) throw new Error('Set GOOGLE_CLOUD_TRANSLATE_API_KEY to update translations. Use --missing <locale> for manual translation.');
  // Protect placeholders, brands and code examples from machine translation.
  const masked = messages.map(message => {
    let prefix = 'ZXQLODE';
    while (message.includes(prefix)) prefix += 'Q';
    const values = [];
    const text = message.replace(/title: \{\{title\}\}|\{\{[^}]+\}\}|\{[a-zA-Z]\w*\}|Lode Web Clipper|Lode Notes|Lode|Markdown|YAML|JSON|Frontmatter|frontmatter|Inbox\/Web|HTTP\(S\)/g, value => {
      values.push(value);
      return `${prefix}${values.length - 1}QXZ`;
    });
    return { text, restore: value => value.replace(new RegExp(`${prefix}\\s*(\\d+)\\s*QXZ`, 'gi'),
      (match, index) => values[Number(index)] ?? match) };
  });
  const response = await fetch('https://translation.googleapis.com/language/translate/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ q: masked.map(entry => entry.text), source: 'en', target: locale, format: 'text' }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Google Cloud Translation returned HTTP ${response.status} for ${locale}.`);
  const data = await response.json();
  if (data.data?.translations?.length !== messages.length) throw new Error(`Incomplete translation response for ${locale}.`);
  return data.data.translations.map((entry, index) => masked[index].restore(entry.translatedText));
}

export async function main() {
  const messages = extractMessages();
  if (process.argv.includes('--messages')) {
    console.log(JSON.stringify(messages, null, 2));
    return;
  }
  const missingIndex = process.argv.indexOf('--missing');
  const selected = missingIndex >= 0 ? process.argv[missingIndex + 1] : undefined;
  const files = readdirSync('lib/locales').filter(file => file.endsWith('.json') && (!selected || file === `${selected}.json`));
  if (!files.length) throw new Error('No matching locale catalogs.');
  let invalid = 0;
  for (const file of files) {
    const path = join('lib/locales', file);
    const locale = file.slice(0, -5);
    const catalog = JSON.parse(readFileSync(path, 'utf8'));
    for (const [source, value] of Object.entries(catalog)) {
      if (!validTranslation(source, value)) {
        console.error(`${locale}: invalid translation: ${source}`);
        invalid++;
      }
    }
    const missing = messages.filter(source => !Object.hasOwn(catalog, source));
    if (selected) {
      console.log(JSON.stringify(Object.fromEntries(missing.map(source => [source, ''])), null, 2));
      continue;
    }
    if (process.argv.includes('--update')) {
      for (let start = 0; start < missing.length; start += 30) {
        const batch = missing.slice(start, start + 30);
        const translations = await translate(batch, locale);
        batch.forEach((source, index) => {
          if (validTranslation(source, translations[index])) catalog[source] = translations[index];
          else { console.error(`${locale}: rejected placeholders: ${source}`); invalid++; }
        });
        writeFileSync(path, JSON.stringify(Object.fromEntries(Object.entries(catalog).sort(([a], [b]) => a.localeCompare(b))), null, 2) + '\n');
      }
    }
    console.log(`${locale}: ${messages.filter(source => !Object.hasOwn(catalog, source)).length} missing / ${messages.length} messages`);
  }
  if (invalid) process.exitCode = 1;
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/update-translations.mjs')) await main();
