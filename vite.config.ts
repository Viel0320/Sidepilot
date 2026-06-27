import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crx } from '@crxjs/vite-plugin';
import { defineConfig } from 'vite';
import { copyExtensionStaticAssets } from './scripts/copy-extension-static-assets.mjs';
import manifest from './manifest.json' with { type: 'json' };

const rootDir = fileURLToPath(new URL('.', import.meta.url));
// CRXJS Development Manifest (Point dev-mode Chrome loading at source entries while production and manual unpacked loading use the generated dist package only.)
const devManifest = {
  ...manifest,
  background: {
    ...manifest.background,
    service_worker: 'src/entry/service-worker.ts'
  },
  side_panel: {
    ...manifest.side_panel,
    default_path: 'sidepanel.dev.html'
  },
  content_scripts: manifest.content_scripts.map((script) => ({
    ...script,
    js: (script.js || []).map((file) => file === 'content-scripts/hide-scrollbars.js'
      ? 'content-scripts/hide-scrollbars.ts'
      : file)
  }))
};

export default defineConfig(({ command }) => {
  const isServe = command === 'serve';

  return {
    // Extension Build Root (Treat the repository root as the build context so manifest-relative source paths stay visible to Vite and the copy step.)
    root: rootDir,
    publicDir: false,
    build: {
      // Extension Package Directory (Emit a loadable unpacked-extension package without mixing generated files into source folders.)
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      minify: false,
      target: 'es2022',
      rollupOptions: isServe
        ? {}
        : {
          // Extension Entrypoint Set (Bundle every executable MV3 entry explicitly so output filenames remain stable for manifest.json and sidepanel.html.)
          input: {
            sidepanel: resolve(rootDir, 'src/entry/sidepanel.ts'),
            'service-worker': resolve(rootDir, 'src/entry/service-worker.ts'),
            'content-scripts/hide-scrollbars': resolve(rootDir, 'content-scripts/hide-scrollbars.ts')
          },
          output: {
            // Fixed Output Names (Avoid hashed entry filenames because Chrome extension manifests and HTML module tags reference deterministic file paths.)
            entryFileNames: '[name].js',
            chunkFileNames: () => 'chunks/shared.js',
            assetFileNames: 'assets/[name][extname]'
          }
        }
    },
    plugins: isServe
      ? [
        crx({
          // CRXJS Dev Manifest (Let the Chrome Extension Vite plugin discover MV3 entries and inject its reload/HMR runtime only during npm run dev.)
          manifest: devManifest
        })
      ]
      : [
        {
          name: 'sidepilot-static-extension-assets',
          closeBundle() {
            // Static Asset Copy Hook (Copy non-bundled extension files after Rollup writes JavaScript so dist can be loaded directly as an unpacked extension.)
            copyExtensionStaticAssets(rootDir);
          }
        }
      ],
    server: {
      // Extension Dev Server Port (Use a stable port so Chrome's CRXJS runtime can reconnect consistently while the extension is loaded unpacked from dist.)
      port: 5173,
      strictPort: false
    }
  };
});
