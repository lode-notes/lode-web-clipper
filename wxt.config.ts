import { defineConfig } from 'wxt';
import { extensionDependencies } from './build/extension-dependencies';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Lode Web Clipper',
    homepage_url: 'https://github.com/lode-notes/lode-web-clipper',
    permissions: ['activeTab', 'scripting', 'storage', ...(browser === 'safari' ? [] : ['downloads' as const])],
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'lode-web-clipper@lode-notes',
          strict_min_version: '140.0',
          data_collection_permissions: { required: ['none'] },
        },
        gecko_android: { strict_min_version: '142.0' },
      },
    }),
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
  }),
  hooks: {
    'build:publicAssets': (wxt, files) => {
      files.push({ absoluteSrc: `${wxt.config.root}/LICENSE`, relativeDest: 'LICENSE.txt' });
    },
    'vite:build:extendConfig': ([entrypoint], config) => {
      // WXT builds content scripts and extension pages in separate bundles.
      config.build ??= {};
      config.build.license = { fileName: `licenses/${entrypoint?.name ?? 'extension'}.txt` };
      config.plugins ??= [];
      config.plugins.push(extensionDependencies());
    },
  },
});
