import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { extractMessages, validTranslation } from './update-translations.mjs';

const catalogs = Object.fromEntries(readdirSync('lib/locales').map(file =>
  [`./locales/${file}`, JSON.parse(readFileSync(`lib/locales/${file}`, 'utf8'))]));

function runtime(value = 'system', languages = ['en-US'], storageFails = false) {
  const source = readFileSync('lib/i18n.ts', 'utf8')
    .replace("import { browser } from 'wxt/browser';", '')
    .replace(/import\.meta\.glob[^\n]+/, 'testCatalogs;');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const context = {
    exports: {}, testCatalogs: catalogs, navigator: { languages },
    document: { documentElement: { lang: 'page-language', dir: 'page-direction' } },
    browser: { storage: { local: { get: async () => {
      if (storageFails) throw new Error('unavailable');
      return { 'interface-language': value };
    } } } },
  };
  vm.runInNewContext(code, context);
  return context;
}

test('same 20 languages as the app, complete valid catalogs', () => {
  assert.equal(runtime().exports.interfaceLanguages.length, 20);
  const messages = extractMessages();
  for (const [file, catalog] of Object.entries(catalogs)) {
    for (const message of messages) assert.ok(validTranslation(message, catalog[message]), `${file}: ${message}`);
  }
});

test('browser language resolution handles scripts, region tags and unsupported languages', () => {
  const { resolveLanguage } = runtime().exports;
  assert.equal(resolveLanguage('fr', ['de']), 'fr');
  assert.equal(resolveLanguage('system', ['xx', 'es-MX']), 'es');
  assert.equal(resolveLanguage('system', ['zh-Hant-HK']), 'zh-TW');
  assert.equal(resolveLanguage('system', ['zh-SG']), 'zh-CN');
  assert.equal(resolveLanguage('invalid', ['bad_tag', 'xx']), 'en');
});

test('saved choice, English fallback and interpolation preserve user data', async () => {
  const { exports: api } = runtime('es');
  await api.initI18n();
  assert.equal(api.t('Settings'), catalogs['./locales/es.json'].Settings);
  assert.equal(api.t('Unknown message {name}', { name: '<img src=x>' }), 'Unknown message <img src=x>');
  assert.equal(api.t('Unknown {name}'), 'Unknown {name}');
  assert.equal(api.t('toString'), 'toString');
});

test('RTL only changes extension documents, with isolated dynamic values', async () => {
  const context = runtime('ar');
  await context.exports.initI18n();
  assert.equal(context.document.documentElement.lang, 'page-language');
  assert.equal(context.document.documentElement.dir, 'page-direction');
  assert.equal(context.exports.t('Unknown {name}', { name: 'notes/file' }), 'Unknown \u2068notes/file\u2069');
  await context.exports.initI18n(true);
  assert.equal(context.document.documentElement.lang, 'ar');
  assert.equal(context.document.documentElement.dir, 'rtl');
});

test('unavailable storage still follows system language', async () => {
  const context = runtime('de', ['fr-CA'], true);
  await context.exports.initI18n(true);
  assert.equal(context.document.documentElement.lang, 'fr');
});

test('all HTML translation markers resolve to literal messages', () => {
  const source = readFileSync('lib/page-messages.ts', 'utf8');
  const keys = new Set([...source.matchAll(/^\s+(?:'([^']+)'|([\w-]+)): \(\) => t\(/gm)].map(match => match[1] ?? match[2]));
  for (const file of readdirSync('entrypoints', { recursive: true }).filter(file => file.endsWith('.html'))) {
    const html = readFileSync(`entrypoints/${file}`, 'utf8');
    for (const [, key] of html.matchAll(/data-i18n(?:-(?:title|placeholder|aria-label))?="([^"]+)"/g)) {
      assert.ok(keys.has(key), `${file}: ${key}`);
    }
  }
});
