import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';

const STATIC_EXTENSION_ASSETS = [
  'manifest.json',
  'sidepanel.html',
  'sidepanel.css',
  'assets',
  '_locales'
];
const BOOKMARK_ICON_ASSET_DIR = join('assets', 'bookmark-icons');
const BOOKMARK_ICON_INDEX_FILE = 'index.json';
const SUPPORTED_BOOKMARK_ICON_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.avif', '.bmp']);

export function copyExtensionStaticAssets(rootDir) {
  // Extension Static Asset Copy (Mirror manifest-addressed files into dist so Chrome can load the built package without reading source-only directories.)
  const distDir = join(rootDir, 'dist');

  for (const relativePath of STATIC_EXTENSION_ASSETS) {
    const sourcePath = join(rootDir, relativePath);
    const targetPath = join(distDir, relativePath);
    mkdirSync(dirname(targetPath), { recursive: true });
    cpSync(sourcePath, targetPath, { recursive: true, force: true });
  }

  writeBookmarkIconAssetIndex(rootDir, distDir);
}

function writeBookmarkIconAssetIndex(rootDir, distDir) {
  // Bookmark Icon Asset Index (Expose packaged icon filenames to runtime code because Chrome extension pages cannot enumerate asset directories.)
  const sourceDir = join(rootDir, BOOKMARK_ICON_ASSET_DIR);
  const indexPath = join(distDir, BOOKMARK_ICON_ASSET_DIR, BOOKMARK_ICON_INDEX_FILE);
  const files = readdirSync(sourceDir)
    .filter((file) => SUPPORTED_BOOKMARK_ICON_EXTENSIONS.has(extname(file).toLowerCase()))
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));

  writeFileSync(indexPath, `${JSON.stringify({ files }, null, 2)}\n`, 'utf8');
}
