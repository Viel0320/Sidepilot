import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

buildExtensionPackage();

const {
  DNR_PRIORITY_FRAME_EXTENSION_INITIATOR,
  DNR_PRIORITY_FRAME_ORIGIN_FALLBACK,
  DNR_PRIORITY_FRAME_TAB_FALLBACK,
  DNR_PRIORITY_MOBILE_UA_SUBRESOURCE,
  DNR_PRIORITY_SERVICE_WORKER_BLOCK,
  DNR_PRIORITY_SIDE_WINDOW_MOBILE_UA,
  FRAME_COMPAT_RULE_IDS,
  MOBILE_UA_RULE_IDS,
  SERVICE_WORKER_BLOCK_RULE_IDS,
  SIDE_PANEL_SITE_RULE_ID_BASE,
  SIDE_PANEL_SHARED_RULE_IDS,
  SIDE_PANEL_RULE_IDS,
  SIDE_WINDOW_UA_RULE_ID,
  buildFrameOriginFallbackRule,
  buildFrameCompatibilityRules,
  buildMobileUserAgentRules,
  buildSidePanelRuleUpdatePlan,
  buildServiceWorkerBlockRules,
  buildSharedFrameCompatibilityRules,
  buildSideWindowMobileUaRule
} = await import('../src/domain/dnr-rule-builder.ts');
const {
  extractFaviconCandidates,
  isSupportedFaviconResponse,
  resolveFaviconUrl
} = await import('../src/domain/favicon-utils.ts');
const {
  isCaptureMessage,
  isDiagnosticsMessage,
  isNavigationMessage,
  isSidePanelStateMessage
} = await import('../src/worker/service-worker-message-router.ts');
const {
  createSidePanelRuleLeaseRegistry
} = await import('../src/worker/side-panel-rule-leases.ts');
const {
  createSidePanelBookmarkIconCache,
  dataUrlToBlob,
  getBookmarkIconCacheKey,
  isSupportedBookmarkIconBlob,
  isSupportedLegacyBookmarkIconBlob
} = await import('../src/sidepanel/sidepanel-bookmark-icon-cache.ts');
const {
  createSidePanelBookmarkDialogController
} = await import('../src/sidepanel/sidepanel-bookmark-dialog-controller.ts');
const {
  applySavedBookmark,
  applyUpdatedBookmark,
  buildBookmarkRecord,
  removeBookmarkById
} = await import('../src/sidepanel/sidepanel-bookmark-records.ts');
const {
  createSidePanelBookmarkMenuController
} = await import('../src/sidepanel/sidepanel-bookmark-menu-controller.ts');
const {
  createSidePanelBookmarkRailDragController
} = await import('../src/sidepanel/sidepanel-bookmark-rail-drag-controller.ts');
const {
  reorderBookmarkRailItems
} = await import('../src/sidepanel/sidepanel-bookmark-order.ts');
const {
  sortBookmarksByRecent,
  touchBookmarkLastOpened
} = await import('../src/sidepanel/sidepanel-bookmark-recency.ts');
const {
  APP_STATE_BOOKMARKS_CHANGED,
  APP_STATE_CAPTURES_CHANGED,
  APP_STATE_ICONS_CHANGED,
  APP_STATE_NOTES_CHANGED,
  APP_STATE_PAGE_STATE_CHANGED,
  createSidePanelAppStateSync
} = await import('../src/sidepanel/sidepanel-app-state-sync.ts');
const {
  DEFAULT_INITIAL_BOOKMARKS,
  buildDefaultInitialBookmarkRecords,
  createSidePanelPersistedState
} = await import('../src/sidepanel/sidepanel-persisted-state.ts');
const {
  createSidePanelRuntimeClient
} = await import('../src/sidepanel/sidepanel-runtime-client.ts');
const {
  createSidePanelSettingsMenuController
} = await import('../src/sidepanel/sidepanel-settings-menu-controller.ts');
const {
  createSidePanelViewerController
} = await import('../src/sidepanel/sidepanel-viewer-controller.ts');
const {
  createSidePanelNavigationPolicyAdapter
} = await import('../src/sidepanel/sidepanel-navigation-policy-adapter.ts');
const {
  formatDiagnosis,
  getDiagnosisSuggestion
} = await import('../src/sidepanel/sidepanel-diagnosis-formatter.ts');
const {
  applyMessageSubstitutions,
  formatDate: formatI18nDate,
  getCurrentLocaleTag
} = await import('../src/sidepanel/sidepanel-i18n.ts');
const {
  createSidePanelLocaleController
} = await import('../src/sidepanel/sidepanel-locale-controller.ts');
const {
  createSidePanelLinkDropController
} = await import('../src/sidepanel/sidepanel-link-drop-controller.ts');
const {
  debounce
} = await import('../src/sidepanel/sidepanel-debounce.ts');
const {
  isStalePrepareError,
  isStaleWorkerError
} = await import('../src/sidepanel/sidepanel-runtime-errors.ts');
const {
  DIAGNOSTIC_OPTIONAL_PERMISSIONS,
  SERVICE_WORKER_RECOVERY_OPTIONAL_PERMISSIONS,
  requestOptionalPermissions
} = await import('../src/sidepanel/sidepanel-permissions.ts');
const {
  buildNoteCaptureRecord,
  captureMatchesQuery,
  getActiveNoteKey,
  mergeCaptureIntoInbox
} = await import('../src/sidepanel/sidepanel-note-capture.ts');
const {
  runSidePanelStartupMigrations,
  writeDefaultInitialBookmarkIconCacheRecords
} = await import('../src/sidepanel/sidepanel-startup-migrations.ts');
const {
  extractDroppedUrl,
  extractHrefFromHtml,
  extractUrlFromText
} = await import('../src/sidepanel/sidepanel-drop-url.ts');
const {
  buildFallbackFaviconUrl,
  compactText,
  getBookmarkInitial,
  getTopLevelHostLabel,
  normalizeComparableUrl
} = await import('../src/sidepanel/sidepanel-text-utils.ts');

const javascriptFiles = [
  'apply-i18n.mjs',
  'scripts/copy-extension-static-assets.mjs',
  'scripts/dev-extension.mjs',
  'scripts/sync-version.mjs',
  'scripts/verify-project.mjs'
];

const distJavascriptFiles = [
  'service-worker.js',
  'sidepanel.js',
  'content-scripts/hide-scrollbars.js',
  'chunks/shared.js'
].map((file) => join('dist', file));

for (const file of javascriptFiles) {
  // JavaScript Parse Check (Run Node's parser over extension modules so syntax regressions fail before manual browser loading.)
  execFileSync('node', ['--check', file], { cwd: root, stdio: 'inherit' });
}

for (const file of distJavascriptFiles) {
  // Bundled JavaScript Parse Check (Parse built extension entries and shared chunks so Vite output regressions fail before loading dist in Chrome.)
  assertFileExists(file);
  execFileSync('node', ['--check', file], { cwd: root, stdio: 'inherit' });
}

const manifest = readJson('manifest.json');
const packageJson = readJson('package.json');
const packageLock = readJson('package-lock.json');
if (manifest.manifest_version !== 3) {
  throw new Error('manifest.json must remain Manifest V3.');
}
verifyManifestPermissions(manifest);
verifyBuiltExtensionPackage(manifest);
verifyGithubWorkflows();
verifyVersionContract(manifest, packageJson, packageLock);
verifyRootHelperScripts();
verifyDevelopmentReloadContract(packageJson);
verifyDependencyList(packageJson);
verifyDomainSourceLayout();

assert.equal(packageJson.scripts?.['sync:version'], 'node scripts/sync-version.mjs', 'package.json must expose npm run sync:version from VERSION.');
assert.equal(packageJson.scripts?.predev, 'npm run sync:version', 'npm run dev must sync generated version fields before launching.');
assert.equal(packageJson.scripts?.build, 'vite build', 'package.json must expose npm run build through Vite extension packaging.');
assert.equal(packageJson.scripts?.prebuild, 'npm run sync:version', 'npm run build must sync generated version fields before packaging.');
assert.equal(packageJson.scripts?.dev, 'node scripts/dev-extension.mjs', 'package.json must expose npm run dev for CRXJS-powered extension development.');
assert.equal(packageJson.scripts?.preverify, 'npm run sync:version', 'npm run verify must sync generated version fields before checking contracts.');
assert.equal(packageJson.scripts?.verify, 'node scripts/verify-project.mjs', 'package.json must expose npm run verify.');
assert.match(packageJson.engines?.node || '', /^>=\d+\.\d+\.\d+$/, 'package.json must declare a minimum Node engine.');
assert.deepEqual(packageJson.dependencies || {}, {}, 'package.json must keep runtime dependencies empty.');
assert.deepEqual(
  Object.keys(packageJson.devDependencies || {}).sort(),
  ['@crxjs/vite-plugin', 'typescript', 'vite'],
  'package.json must keep CRXJS, TypeScript, and Vite as the only phase-two development dependencies.'
);
assert.match(
  packageJson.devDependencies?.typescript || '',
  /^\^?\d+\.\d+\.\d+/,
  'package.json must pin TypeScript to a semver-compatible development dependency.'
);
assert.match(
  packageJson.devDependencies?.vite || '',
  /^\^?\d+\.\d+\.\d+/,
  'package.json must pin Vite to a semver-compatible development dependency.'
);
assert.match(
  packageJson.devDependencies?.['@crxjs/vite-plugin'] || '',
  /^\^?\d+\.\d+\.\d+/,
  'package.json must pin CRXJS to a semver-compatible development dependency.'
);

const localeRoot = join(root, '_locales');
const localeNames = readdirSync(localeRoot);
const localeKeys = new Map();

for (const locale of localeNames) {
  // Locale JSON Check (Parse messages as UTF-8 and compare key sets so PowerShell code-page issues do not hide broken translation files.)
  const messages = readJson(join('_locales', locale, 'messages.json'));
  localeKeys.set(locale, Object.keys(messages).sort());
}

const baselineLocale = manifest.default_locale || 'zh_CN';
const baselineKeys = localeKeys.get(baselineLocale);
if (!baselineKeys) {
  throw new Error(`Default locale ${baselineLocale} is missing.`);
}

for (const [locale, keys] of localeKeys.entries()) {
  const missing = baselineKeys.filter((key) => !keys.includes(key));
  const extra = keys.filter((key) => !baselineKeys.includes(key));
  if (missing.length || extra.length) {
    throw new Error(`${locale} locale key mismatch. missing=${missing.join(',')} extra=${extra.join(',')}`);
  }
}

verifyDnrRules();
verifyServiceWorkerMessageRouter();
verifySidePanelAppStateSync();
await verifySidePanelPersistedState();
await verifySidePanelBookmarkIconCache();
verifySidePanelBookmarkDialogController();
verifySidePanelBookmarkRecords();
verifySidePanelBookmarkMenuController();
verifySidePanelBookmarkOrder();
verifySidePanelBookmarkRecency();
await verifySidePanelBookmarkRailDragController();
verifySidePanelTextUtilities();
verifySidePanelNoteCaptureUtilities();
verifySidePanelI18nUtilities();
await verifySidePanelLocaleController();
await verifySidePanelLinkDropController();
await verifySidePanelDebounceUtility();
verifySidePanelRuntimeErrorUtilities();
await verifySidePanelPermissions();
verifySidePanelDropUrlUtilities();
verifySidePanelDiagnosisFormatter();
await verifySidePanelRuntimeClient();
await verifySidePanelSettingsMenuController();
await verifySidePanelViewerController();
verifySidePanelNavigationPolicyAdapter();
verifySidePanelRuleLeaseRegistry();
verifyFaviconUtilities();
verifyServiceWorkerDnrInstallPath();
verifySidePanelStartupResilience();

console.log('SidePilot verification passed.');

function buildExtensionPackage() {
  // Extension Package Build Gate (Type-check migrated domain modules and run the Vite multi-entry package before importing source artifacts or checking dist paths.)
  execFileSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.json', '--noEmit'], {
    cwd: root,
    stdio: 'inherit'
  });
  execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
    cwd: root,
    stdio: 'inherit'
  });
}

function readJson(file) {
  return JSON.parse(readFileSync(join(root, file), 'utf8'));
}

function readText(file) {
  // Text Fixture Read (Read workflow and source contract files as UTF-8 without implying JSON structure.)
  return readFileSync(join(root, file), 'utf8');
}

function getBookmarkIconAssetFiles(directory) {
  // Bookmark Icon Asset Listing (Mirror the build-time filename filter so tests verify name-based icon matching instead of hard-coded extensions.)
  const supportedExtensions = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.avif', '.bmp']);
  return readdirSync(join(root, directory))
    .filter((file) => supportedExtensions.has(getFileExtension(file).toLowerCase()))
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));
}

function getMatchingBookmarkIconFileName(files, iconName) {
  // Bookmark Icon Name Match (Find the actual packaged file by basename so replacing png/ico/svg assets keeps default icon seeding stable.)
  return files.find((file) => getFileStem(file).toLowerCase() === String(iconName).toLowerCase()) || '';
}

function getFileStem(file) {
  return String(file || '').replace(/\.[^.]+$/, '');
}

function getFileExtension(file) {
  const match = String(file || '').match(/(\.[^.]+)$/);
  return match ? match[1] : '';
}

function assertFileExists(file) {
  // Build Artifact Existence Check (Fail fast when a manifest, HTML, or script reference points at a missing file in the generated extension package.)
  const fullPath = join(root, file);
  assert.equal(existsSync(fullPath), true, `${file} must exist.`);
  assert.equal(statSync(fullPath).isFile(), true, `${file} must be a file.`);
}

function assertDirectoryExists(file) {
  // Build Directory Existence Check (Fail fast when copied extension asset directories are absent from the generated package.)
  const fullPath = join(root, file);
  assert.equal(existsSync(fullPath), true, `${file} must exist.`);
  assert.equal(statSync(fullPath).isDirectory(), true, `${file} must be a directory.`);
}

function verifyManifestPermissions(manifest) {
  // Manifest Permission Boundary (Keep diagnostic observers out of the mandatory install prompt while preserving the core browsing, storage, and recovery capabilities.) This prevents broad permissions from creeping back without an explicit review.
  const requiredPermissions = manifest.permissions || [];
  const optionalPermissions = manifest.optional_permissions || [];

  for (const removedPermission of ['activeTab', 'tabs', 'browsingData', 'declarativeNetRequestFeedback', 'webRequest']) {
    assert.equal(
      requiredPermissions.includes(removedPermission),
      false,
      `${removedPermission} must not be a required install-time permission.`
    );
  }

  for (const requiredPermission of [
    'contextMenus',
    'declarativeNetRequestWithHostAccess',
    'scripting',
    'sidePanel',
    'storage'
  ]) {
    assert.equal(
      requiredPermissions.includes(requiredPermission),
      true,
      `${requiredPermission} must remain a required core permission.`
    );
  }

  for (const optionalPermission of ['browsingData', 'declarativeNetRequestFeedback', 'webRequest']) {
    assert.equal(
      optionalPermissions.includes(optionalPermission),
      true,
      `${optionalPermission} must remain an optional diagnostic permission.`
    );
  }

  assert.deepEqual(
    [...manifest.host_permissions].sort(),
    ['http://*/*', 'https://*/*'],
    'Host permissions must stay explicit for user-opened web content.'
  );
}

function verifyBuiltExtensionPackage(sourceManifest) {
  // Dist Package Contract (Verify Vite emits a loadable unpacked-extension directory with manifest-referenced entrypoints and static assets in stable paths.)
  assertDirectoryExists('dist');
  const builtManifest = readJson(join('dist', 'manifest.json'));
  assert.deepEqual(builtManifest, sourceManifest, 'dist/manifest.json must mirror the source manifest.');

  assertFileExists(join('dist', builtManifest.background.service_worker));
  assert.equal(builtManifest.background.type, 'module', 'Built MV3 worker must remain an ES module.');

  for (const script of builtManifest.content_scripts.flatMap((item) => item.js || [])) {
    assertFileExists(join('dist', script));
  }

  assertFileExists(join('dist', builtManifest.side_panel.default_path));
  verifyBuiltSidePanelHtml(join('dist', builtManifest.side_panel.default_path));

  for (const iconPath of collectManifestIconPaths(builtManifest)) {
    assertFileExists(join('dist', iconPath));
  }

  assertDirectoryExists(join('dist', '_locales'));
  assertDirectoryExists(join('dist', 'assets'));
  assertFileExists(join('dist', 'chunks', 'shared.js'));
}

function verifyGithubWorkflows() {
  // GitHub Workflow Contract (Keep pull request dist builds automatic while release publication remains a manually dispatched maintainer action.)
  const prWorkflow = readText(join('.github', 'workflows', 'pr-dist.yml'));
  const releaseWorkflow = readText(join('.github', 'workflows', 'manual-release.yml'));

  assert.equal(prWorkflow.includes('pull_request:'), true, 'PR dist workflow must run automatically for pull requests.');
  assert.equal(prWorkflow.includes('npm run verify'), true, 'PR dist workflow must run the full verification gate.');
  assert.equal(prWorkflow.includes(`VERSION="$(tr -d '[:space:]' < VERSION)"`), true, 'PR dist workflow must read artifact versions from VERSION.');
  assert.equal(prWorkflow.includes('SHORT_SHA="${GITHUB_SHA::7}"'), true, 'PR dist workflow must include the commit short hash in artifact names.');
  assert.equal(prWorkflow.includes('sidepilot-dist-${VERSION}-${SHORT_SHA}'), true, 'PR dist workflow must name artifacts with version plus commit hash.');
  assert.equal(prWorkflow.includes('zip -r "${{ steps.artifact.outputs.name }}.zip" dist'), true, 'PR dist workflow must package dist with the dist directory preserved at the archive root.');
  assert.equal(prWorkflow.includes('actions/upload-artifact@v4'), true, 'PR dist workflow must upload the generated dist package.');
  assert.equal(prWorkflow.includes('path: ${{ steps.artifact.outputs.name }}.zip'), true, 'PR dist workflow must publish the versioned dist zip as the review artifact.');

  assert.equal(releaseWorkflow.includes('workflow_dispatch:'), true, 'Release workflow must be manually triggered.');
  assert.equal(/\n\s+pull_request:/.test(releaseWorkflow), false, 'Release workflow must not run on pull requests.');
  assert.equal(/\n\s+push:/.test(releaseWorkflow), false, 'Release workflow must not run on push or tag events.');
  assert.equal(releaseWorkflow.includes("description: 'Release tag"), false, 'Release workflow must not accept a manually typed release tag.');
  assert.equal(releaseWorkflow.includes(`VERSION="$(tr -d '[:space:]' < VERSION)"`), true, 'Release workflow must read release versions from VERSION.');
  assert.equal(releaseWorkflow.includes('TAG="v${VERSION}"'), true, 'Release workflow must derive the release tag from VERSION.');
  assert.equal(releaseWorkflow.includes('npm run verify'), true, 'Release workflow must verify the extension before publishing.');
  assert.equal(releaseWorkflow.includes('zip -r "${{ steps.release.outputs.asset }}" dist'), true, 'Release workflow must package dist with the dist directory preserved at the archive root.');
  assert.equal(releaseWorkflow.includes('gh release create'), true, 'Release workflow must create a GitHub Release from the manual dispatch.');
  assert.equal(releaseWorkflow.includes('gh release create "${{ steps.release.outputs.tag }}"'), true, 'Release workflow must publish the tag derived from VERSION.');
}

function verifyVersionContract(manifest, packageJson, packageLock) {
  // Version Source Contract (Keep the human README, Chrome extension manifest, npm metadata, npm lockfile, and CI release version anchored to the root VERSION file.)
  const version = readText('VERSION').trim();
  const readme = readText('README.md');
  const chineseReadme = readText(join('docs', 'README.zh-CN.md'));

  assert.match(version, /^\d+\.\d+\.\d+$/, 'VERSION must contain a Chrome-extension-compatible three-part numeric version.');
  assert.equal(manifest.version, version, 'manifest.json version must match VERSION so Chrome extension metadata and release tags stay aligned.');
  assert.equal(packageJson.version, version, 'package.json version must match VERSION so package metadata and release tags stay aligned.');
  assert.equal(packageLock.version, version, 'package-lock.json root version must match VERSION so npm metadata stays generated from the same source.');
  assert.equal(packageLock.packages?.['']?.version, version, 'package-lock.json package root version must match VERSION so npm ci sees the same package identity.');
  assertReadmeVersion('README.md', readme, version);
  assertReadmeVersion('docs/README.zh-CN.md', chineseReadme, version);
  assert.equal(readme.includes('[docs/README.zh-CN.md](docs/README.zh-CN.md)'), true, 'English README must link to the Chinese README.');
  assert.equal(chineseReadme.includes('[../README.md](../README.md)'), true, 'Chinese README must link back to the English README.');
}

function assertReadmeVersion(file, content, version) {
  // README Version Line Check (Accept the English or Chinese version label while still requiring both documents to reflect VERSION exactly.)
  assert.match(
    content,
    new RegExp(`^(?:CurrentVersion|\\u5f53\\u524d\\u7248\\u672c)[:\\uff1a]\\s*\`${escapeRegExp(version)}\`$`, 'm'),
    `${file} must show the current version from VERSION.`
  );
}

function escapeRegExp(value) {
  // RegExp Literal Escaping (Allow version text from VERSION to be embedded in README checks without treating dots as wildcards.)
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function verifyRootHelperScripts() {
  // Root Helper Script Contract (Keep the one-click Windows dist refresh entry documented and wired to the existing npm build command.)
  const script = readText('update-dist.cmd');
  const readme = readText('README.md');

  assert.equal(script.includes('call npm run build'), true, 'update-dist.cmd must reuse npm run build.');
  assert.equal(readme.includes('update-dist.cmd'), true, 'README must document the one-click dist update script.');
}

function verifyDevelopmentReloadContract(packageJson) {
  // CRXJS Development Reload Contract (Keep automatic Chrome extension reload limited to dev mode while production dist keeps deterministic build outputs.)
  const viteConfig = readText('vite.config.ts');
  const devScript = readText(join('scripts', 'dev-extension.mjs'));
  const readme = readText('README.md');

  assertFileExists('vite.config.ts');
  assert.equal(packageJson.scripts?.dev, 'node scripts/dev-extension.mjs', 'npm run dev must launch the supervised extension development script.');
  assert.equal(existsSync(join(root, 'vite.config.js')), false, 'vite.config.js must not remain after migrating the Vite config to TypeScript.');
  assert.equal(viteConfig.includes("import { crx } from '@crxjs/vite-plugin';"), true, 'vite.config.ts must import the CRXJS Vite plugin.');
  assert.equal(viteConfig.includes('const isServe = command === \'serve\';'), true, 'vite.config.ts must isolate CRXJS to Vite serve mode.');
  assert.equal(viteConfig.includes("service_worker: 'src/entry/service-worker.ts'"), true, 'vite.config.ts must point CRXJS dev mode at the typed source worker entry.');
  assert.equal(viteConfig.includes("default_path: 'sidepanel.dev.html'"), true, 'vite.config.ts must point CRXJS dev mode at the source Side Panel HTML.');
  assert.equal(viteConfig.includes("content-scripts/hide-scrollbars.ts"), true, 'vite.config.ts must point CRXJS dev mode at the typed content script source.');
  assert.equal(viteConfig.includes("resolve(rootDir, 'src/entry/sidepanel.ts')"), true, 'vite.config.ts must build the Side Panel bundle from the typed source entry.');
  assert.equal(viteConfig.includes("resolve(rootDir, 'src/entry/service-worker.ts')"), true, 'vite.config.ts must build the worker bundle from the typed source entry.');
  assert.equal(viteConfig.includes("resolve(rootDir, 'content-scripts/hide-scrollbars.ts')"), true, 'vite.config.ts must build the content script bundle from the typed source entry.');
  assert.equal(viteConfig.includes('crx({'), true, 'vite.config.ts must enable CRXJS for development reload support.');
  assert.equal(viteConfig.includes('copyExtensionStaticAssets(rootDir)'), true, 'vite.config.ts must keep the production static asset copy path.');
  assert.equal(devScript.includes('--noEmit'), true, 'dev-extension.mjs must type-check migrated domain modules without emitting root JavaScript twins.');
  assert.equal(devScript.includes('--watch'), true, 'dev-extension.mjs must run TypeScript in watch mode for migrated domain modules.');
  assert.equal(devScript.includes('vite.js'), true, 'dev-extension.mjs must start the Vite dev server.');
  assert.equal(devScript.includes('copyExtensionStaticAssets(root)'), true, 'dev-extension.mjs must refresh static assets and the Bookmark icon index before CRXJS serves source entries.');
  assert.equal(readme.includes('npm run dev'), true, 'README must document the CRXJS development reload command.');
  assertFileExists('sidepanel.dev.html');
  assert.equal(readText('sidepanel.dev.html').includes('src="/src/entry/sidepanel.ts"'), true, 'sidepanel.dev.html must load the typed source Side Panel entry for Vite serve mode.');
}

function verifyDependencyList(packageJson) {
  // Dependency Requirements Contract (Keep the root requirements file synchronized with package.json so dependency reviews do not rely on memory.)
  const dependencyList = readText('requirements.txt');
  const readme = readText('README.md');

  assert.equal(dependencyList.includes('Runtime Dependencies'), true, 'requirements.txt must document the empty runtime dependency set.');
  for (const [name, version] of Object.entries(packageJson.devDependencies || {})) {
    assert.equal(dependencyList.includes(`${name}@${version}`), true, `requirements.txt must document ${name} ${version}.`);
  }
  assert.equal(readme.includes('requirements.txt'), true, 'README must point maintainers at the root requirements file.');
}

function verifyDomainSourceLayout() {
  // Domain Source Layout Contract (Keep migrated TypeScript domain modules under src/domain and prevent the old root same-name JavaScript twin pattern from returning.)
  for (const file of [
    'content-scripts/hide-scrollbars.ts',
    'src/domain/navigation-policy.ts',
    'src/domain/dnr-rule-builder.ts',
    'src/domain/favicon-utils.ts',
    'src/entry/service-worker.ts',
    'src/entry/sidepanel.ts',
    'src/infrastructure/app-state-repository.ts',
    'src/sidepanel/sidepanel-app-state-sync.ts',
    'src/sidepanel/sidepanel-bookmark-dialog-controller.ts',
    'src/sidepanel/sidepanel-bookmark-icon-cache.ts',
    'src/sidepanel/sidepanel-bookmark-menu-controller.ts',
    'src/sidepanel/sidepanel-bookmark-recency.ts',
    'src/sidepanel/sidepanel-bookmark-order.ts',
    'src/sidepanel/sidepanel-bookmark-records.ts',
    'src/sidepanel/sidepanel-bookmark-rail-drag-controller.ts',
    'src/sidepanel/sidepanel-debounce.ts',
    'src/sidepanel/sidepanel-diagnosis-formatter.ts',
    'src/sidepanel/sidepanel-drop-url.ts',
    'src/sidepanel/sidepanel-i18n.ts',
    'src/sidepanel/sidepanel-locale-controller.ts',
    'src/sidepanel/sidepanel-link-drop-controller.ts',
    'src/sidepanel/sidepanel-navigation-policy-adapter.ts',
    'src/sidepanel/sidepanel-note-capture.ts',
    'src/sidepanel/sidepanel-permissions.ts',
    'src/sidepanel/sidepanel-runtime-client.ts',
    'src/sidepanel/sidepanel-runtime-errors.ts',
    'src/sidepanel/sidepanel-persisted-state.ts',
    'src/sidepanel/sidepanel-settings-menu-controller.ts',
    'src/sidepanel/sidepanel-startup-migrations.ts',
    'src/sidepanel/sidepanel-text-utils.ts',
    'src/sidepanel/sidepanel-viewer-controller.ts',
    'src/worker/service-worker-message-router.ts',
    'src/worker/side-panel-rule-leases.ts'
  ]) {
    assertFileExists(file);
  }

  for (const removedRootTwin of [
    'navigation-policy.ts',
    'navigation-policy.js',
    'dnr-rule-builder.ts',
    'dnr-rule-builder.js',
    'favicon-utils.ts',
    'favicon-utils.js',
    'src/domain/navigation-policy.js',
    'src/domain/dnr-rule-builder.js',
    'src/domain/favicon-utils.js',
    'content-scripts/hide-scrollbars.js',
    'service-worker.js',
    'sidepanel.js',
    'vite.config.js',
    'app-state-repository.js',
    'app-state-repository.d.ts',
    'service-worker-message-router.js',
    'sidepanel-app-state-sync.js',
    'sidepanel-bookmark-icon-cache.js',
    'sidepanel-runtime-client.js',
    'sidepanel-persisted-state.js',
    'side-panel-rule-leases.js'
  ]) {
    assert.equal(existsSync(join(root, removedRootTwin)), false, `${removedRootTwin} must not exist as a generated TypeScript twin.`);
  }

  const contentScriptSource = readText('content-scripts/hide-scrollbars.ts');
  assert.equal(contentScriptSource.includes('Content Script TypeScript Entrypoint'), true, 'Typed content script entry must document its Vite-to-manifest source boundary.');
  assert.equal(contentScriptSource.includes('installDirectFrameLocationSync();'), true, 'Typed content script must install direct iframe URL tracking for main-window handoff.');
  assert.equal(contentScriptSource.includes("window.addEventListener('hashchange', notifyDirectFrameLocation)"), true, 'Typed content script must report iframe hash route changes.');
  assert.equal(contentScriptSource.includes('history.pushState = function sidePilotPushState'), true, 'Typed content script must report SPA pushState route changes.');
  assert.equal(contentScriptSource.includes('history.replaceState = function sidePilotReplaceState'), true, 'Typed content script must report SPA replaceState route changes.');
  assert.equal(contentScriptSource.includes('window.setInterval(notifyDirectFrameLocation, frameLocationPollIntervalMs)'), true, 'Typed content script must poll iframe URL changes that happen in the page main world.');
  assert.equal(readText('src/entry/service-worker.ts').includes('../domain/dnr-rule-builder.ts'), true, 'Typed worker entry must import DNR domain code from src/domain.');
  assert.equal(readText('src/entry/service-worker.ts').includes('../infrastructure/app-state-repository.ts'), true, 'Typed worker entry must import app-state repository code from src/infrastructure.');
  assert.equal(readText('src/entry/service-worker.ts').includes('../worker/service-worker-message-router.ts'), true, 'Typed worker entry must import worker message routing from src/worker.');
  assert.equal(readText('src/entry/service-worker.ts').includes('../worker/side-panel-rule-leases.ts'), true, 'Typed worker entry must import Side Panel rule leases from src/worker.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../domain/navigation-policy.ts'), true, 'Typed Side Panel entry must import Navigation Policy domain code from src/domain.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../infrastructure/app-state-repository.ts'), true, 'Typed Side Panel entry must import app-state repository code from src/infrastructure.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-runtime-client.ts'), true, 'Typed Side Panel entry must import runtime client code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-persisted-state.ts'), true, 'Typed Side Panel entry must import persisted state code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-dialog-controller.ts'), true, 'Typed Side Panel entry must import bookmark dialog controller code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-icon-cache.ts'), true, 'Typed Side Panel entry must import bookmark icon cache code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-menu-controller.ts'), true, 'Typed Side Panel entry must import bookmark menu controller code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-order.ts'), true, 'Typed Side Panel entry must import bookmark order code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-recency.ts'), true, 'Typed Side Panel entry must import bookmark recency projection code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-records.ts'), true, 'Typed Side Panel entry must import bookmark record projection code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-bookmark-rail-drag-controller.ts'), true, 'Typed Side Panel entry must import bookmark rail drag controller code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes("allBookmarksMenuButton.addEventListener('mouseenter', openAllBookmarksMenuFromHover)"), true, 'Typed Side Panel entry must open the complete Bookmark menu immediately on hover.');
  assert.equal(readText('src/entry/sidepanel.ts').includes("allBookmarksMenuButton.addEventListener('mouseleave', handleAllBookmarksMenuHoverLeave)"), true, 'Typed Side Panel entry must close the complete Bookmark menu after hover leaves the trigger.');
  assert.equal(readText('src/entry/sidepanel.ts').includes("allBookmarksMenu.addEventListener('mouseleave', handleAllBookmarksMenuHoverLeave)"), true, 'Typed Side Panel entry must close the complete Bookmark menu after hover leaves the dropdown.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('ALL_BOOKMARKS_HOVER_CLOSE_DELAY_MS'), true, 'Typed Side Panel entry must delay hover-close to prevent accidental menu collapse.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-debounce.ts'), true, 'Typed Side Panel entry must import debounce utility code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-diagnosis-formatter.ts'), true, 'Typed Side Panel entry must import diagnosis formatter code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-drop-url.ts'), true, 'Typed Side Panel entry must import drop URL code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-i18n.ts'), true, 'Typed Side Panel entry must import i18n utility code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-locale-controller.ts'), true, 'Typed Side Panel entry must import locale controller code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-link-drop-controller.ts'), true, 'Typed Side Panel entry must import link drop controller code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-navigation-policy-adapter.ts'), true, 'Typed Side Panel entry must import navigation policy adapter code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-note-capture.ts'), true, 'Typed Side Panel entry must import note capture code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-permissions.ts'), true, 'Typed Side Panel entry must import optional permission code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-settings-menu-controller.ts'), true, 'Typed Side Panel entry must import settings menu controller code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-startup-migrations.ts'), true, 'Typed Side Panel entry must import startup migration code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-text-utils.ts'), true, 'Typed Side Panel entry must import text utility code from src/sidepanel.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('../sidepanel/sidepanel-viewer-controller.ts'), true, 'Typed Side Panel entry must import viewer controller code from src/sidepanel.');
  assert.equal(readText('src/sidepanel/sidepanel-viewer-controller.ts').includes('./sidepanel-runtime-errors.ts'), true, 'Viewer controller must own stale runtime error matching for frame preparation.');
  assert.equal(readText('src/entry/sidepanel.ts').includes('function renderBookmark('), false, 'Typed Side Panel entry must not keep the removed legacy Bookmark card renderer.');
  assert.equal(readText('sidepanel.html').includes('bookmarkTemplate'), false, 'sidepanel.html must not keep the removed legacy Bookmark card template.');
  verifySidePanelDockHtmlContract('sidepanel.html');
  verifySidePanelDockHtmlContract('sidepanel.dev.html');
}

function verifySidePanelDockHtmlContract(file) {
  // Side Panel Dock HTML Contract (Keep crowded viewer commands in Settings while the bottom dock exposes recent Bookmarks plus a complete Bookmark menu.)
  const html = readText(file);
  assert.equal(html.includes('id="allBookmarksMenuButton"'), true, `${file} must expose the complete Bookmark menu button in the dock.`);
  assert.equal(html.includes('id="allBookmarksMenu"'), true, `${file} must include the complete Bookmark dropdown container.`);
  assert.equal(html.includes('id="reloadMenuItem"'), true, `${file} must keep Reload inside the Settings menu.`);
  assert.equal(html.includes('id="openMainWindowMenuItem"'), true, `${file} must keep Open in main window inside the Settings menu.`);
  assert.equal(html.includes('id="railRefreshButton"'), false, `${file} must not put Reload back into the crowded bottom dock.`);
  assert.equal(html.includes('id="railOpenMainWindowButton"'), false, `${file} must not put Open in main window back into the crowded bottom dock.`);
  verifyViewerClipboardWritePolicy(file, html);
}

function verifyBuiltSidePanelHtml(file) {
  // Side Panel HTML Reference Check (Ensure copied HTML still points at the deterministic stylesheet and Vite entry script names inside dist.)
  const html = readFileSync(join(root, file), 'utf8');
  assert.equal(html.includes('href="sidepanel.css"'), true, `${file} must reference sidepanel.css.`);
  assert.equal(html.includes('src="sidepanel.js"'), true, `${file} must reference sidepanel.js.`);
  verifyViewerClipboardWritePolicy(file, html);
  assertFileExists(join('dist', 'sidepanel.css'));
  assertFileExists(join('dist', 'sidepanel.js'));
}

function verifyViewerClipboardWritePolicy(file, html) {
  // Viewer Clipboard Policy Contract (Keep clipboard delegation attached to the embedded viewer iframe so web-page copy buttons work without widening extension manifest permissions.)
  assert.equal(html.includes('id="linkFrame"'), true, `${file} must keep the Side Panel viewer iframe.`);
  assert.equal(
    html.includes('allow="clipboard-write *"'),
    true,
    `${file} must delegate clipboard-write to embedded viewer pages.`
  );
}

function collectManifestIconPaths(manifest) {
  // Manifest Icon Reference Collection (Check every icon path Chrome can load from action and extension metadata without duplicating manifest traversal at call sites.)
  return [
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {})
  ];
}

function verifyDnrRules() {
  // DNR Rule Regression Set (Exercise representative builder outputs so session rule IDs, priorities, and fallback matching contracts stay explicit.)
  const parsedUrl = new URL('https://example.com/path/page.html');
  const otherParsedUrl = new URL('https://example.org/next');
  const extensionId = 'sidepilot-extension-id';
  const frameRules = buildFrameCompatibilityRules(parsedUrl, true, true, true, extensionId);
  const sharedFrameRules = buildSharedFrameCompatibilityRules(true, true, true, extensionId);
  const leasedFrameRule = buildFrameOriginFallbackRule(parsedUrl, SIDE_PANEL_SITE_RULE_ID_BASE, true);
  const otherLeasedFrameRule = buildFrameOriginFallbackRule(otherParsedUrl, SIDE_PANEL_SITE_RULE_ID_BASE + 2, true);
  const mobileUaRules = buildMobileUserAgentRules(true, true, true, extensionId);
  const serviceWorkerRules = buildServiceWorkerBlockRules(parsedUrl, true);
  const leasedServiceWorkerRules = buildServiceWorkerBlockRules(parsedUrl, true, SIDE_PANEL_SITE_RULE_ID_BASE + 1);
  const otherLeasedServiceWorkerRules = buildServiceWorkerBlockRules(otherParsedUrl, true, SIDE_PANEL_SITE_RULE_ID_BASE + 3);
  const sideWindowRule = buildSideWindowMobileUaRule(42, true);
  const allRules = [
    ...frameRules,
    ...sharedFrameRules,
    leasedFrameRule,
    otherLeasedFrameRule,
    ...mobileUaRules,
    ...serviceWorkerRules,
    ...leasedServiceWorkerRules,
    ...otherLeasedServiceWorkerRules,
    sideWindowRule
  ];

  assertRuleIdsAreUnique([...frameRules, ...mobileUaRules, ...serviceWorkerRules, sideWindowRule]);
  assertRuleIdsAreUnique([...sharedFrameRules, ...mobileUaRules, leasedFrameRule, otherLeasedFrameRule, ...leasedServiceWorkerRules, ...otherLeasedServiceWorkerRules]);
  assertRulePrioritiesAreValid(allRules);
  assertSharedAndSiteRulesAreSplit(sharedFrameRules, leasedFrameRule, otherLeasedFrameRule, leasedServiceWorkerRules[0], otherLeasedServiceWorkerRules[0]);
  assertSidePanelRuleUpdatePlan(sharedFrameRules, mobileUaRules, leasedFrameRule, leasedServiceWorkerRules[0], otherLeasedFrameRule, otherLeasedServiceWorkerRules[0]);
  assertFrameFallbackRules(frameRules);
  assertServiceWorkerBlockRules(parsedUrl);
  assert.equal(
    sideWindowRule.priority,
    DNR_PRIORITY_SIDE_WINDOW_MOBILE_UA,
    'Side Window mobile User-Agent rule must use its named priority.'
  );
}

function assertRuleIdsAreUnique(rules) {
  // DNR Rule ID Uniqueness (Prevent updateSessionRules collisions that would overwrite or reject unrelated SidePilot session rules.)
  const ids = rules.map((rule) => rule.id);
  assert.equal(new Set(ids).size, ids.length, `DNR rule IDs must be unique: ${ids.join(', ')}`);
}

function assertRulePrioritiesAreValid(rules) {
  // DNR Priority Legality (Keep generated priorities inside Chrome's positive integer contract and tied to the documented conflict ordering.)
  const expectedPrioritiesById = new Map([
    [FRAME_COMPAT_RULE_IDS[0], DNR_PRIORITY_FRAME_EXTENSION_INITIATOR],
    [FRAME_COMPAT_RULE_IDS[1], DNR_PRIORITY_FRAME_TAB_FALLBACK],
    [FRAME_COMPAT_RULE_IDS[2], DNR_PRIORITY_FRAME_ORIGIN_FALLBACK],
    [MOBILE_UA_RULE_IDS[0], DNR_PRIORITY_MOBILE_UA_SUBRESOURCE],
    [SERVICE_WORKER_BLOCK_RULE_IDS[0], DNR_PRIORITY_SERVICE_WORKER_BLOCK],
    [SIDE_PANEL_SITE_RULE_ID_BASE, DNR_PRIORITY_FRAME_ORIGIN_FALLBACK],
    [SIDE_PANEL_SITE_RULE_ID_BASE + 1, DNR_PRIORITY_SERVICE_WORKER_BLOCK],
    [SIDE_PANEL_SITE_RULE_ID_BASE + 2, DNR_PRIORITY_FRAME_ORIGIN_FALLBACK],
    [SIDE_PANEL_SITE_RULE_ID_BASE + 3, DNR_PRIORITY_SERVICE_WORKER_BLOCK],
    [SIDE_WINDOW_UA_RULE_ID, DNR_PRIORITY_SIDE_WINDOW_MOBILE_UA]
  ]);

  for (const rule of rules) {
    assert.equal(Number.isInteger(rule.priority), true, `DNR rule ${rule.id} priority must be an integer.`);
    assert.equal(rule.priority > 0, true, `DNR rule ${rule.id} priority must be positive.`);
    assert.equal(rule.priority, expectedPrioritiesById.get(rule.id), `DNR rule ${rule.id} must use its named priority.`);
  }

  assert.equal(
    DNR_PRIORITY_SERVICE_WORKER_BLOCK > DNR_PRIORITY_FRAME_EXTENSION_INITIATOR,
    true,
    'Service worker block rule must outrank frame header rewrites.'
  );
  assert.equal(
    DNR_PRIORITY_FRAME_EXTENSION_INITIATOR > DNR_PRIORITY_FRAME_TAB_FALLBACK,
    true,
    'Extension-initiated frame rule must outrank tab fallback frame rule.'
  );
  assert.equal(
    DNR_PRIORITY_FRAME_TAB_FALLBACK > DNR_PRIORITY_FRAME_ORIGIN_FALLBACK,
    true,
    'Tab fallback frame rule must outrank origin fallback frame rule.'
  );
  assert.equal(
    DNR_PRIORITY_SIDE_WINDOW_MOBILE_UA > DNR_PRIORITY_MOBILE_UA_SUBRESOURCE,
    true,
    'Side Window mobile User-Agent rule must outrank side-panel subresource UA rule.'
  );
}

function assertSharedAndSiteRulesAreSplit(sharedFrameRules, leasedFrameRule, otherLeasedFrameRule, leasedServiceWorkerRule, otherLeasedServiceWorkerRule) {
  // DNR Shared/Site Split (Guard against regressing to one fixed host rule that replaces every open Side Panel instance.)
  assert.equal(
    sharedFrameRules.some((rule) => rule.condition?.urlFilter?.includes('example.com')),
    false,
    'Shared frame rules must not contain a concrete target host.'
  );
  assert.equal(leasedFrameRule.id, SIDE_PANEL_SITE_RULE_ID_BASE, 'Leased frame fallback rule must use caller-owned site id.');
  assert.equal(otherLeasedFrameRule.id, SIDE_PANEL_SITE_RULE_ID_BASE + 2, 'Second leased frame fallback rule must be able to coexist.');
  assert.equal(leasedServiceWorkerRule.id, SIDE_PANEL_SITE_RULE_ID_BASE + 1, 'Leased SW block rule must use caller-owned site id.');
  assert.equal(otherLeasedServiceWorkerRule.id, SIDE_PANEL_SITE_RULE_ID_BASE + 3, 'Second leased SW block rule must be able to coexist.');
  assert.notEqual(leasedFrameRule.condition.urlFilter, otherLeasedFrameRule.condition.urlFilter, 'Leased frame rules should retain their own host filters.');
  assert.notEqual(leasedServiceWorkerRule.condition.urlFilter, otherLeasedServiceWorkerRule.condition.urlFilter, 'Leased SW rules should retain their own host filters.');
}

function assertSidePanelRuleUpdatePlan(sharedFrameRules, mobileUaRules, leasedFrameRule, leasedServiceWorkerRule, otherLeasedFrameRule, otherLeasedServiceWorkerRule) {
  // Side Panel DNR Install Scope (Verify a panel refresh removes shared rules plus only its own site lease, leaving another window's host-specific lease in place.)
  const currentLeaseRuleIds = [leasedFrameRule.id, leasedServiceWorkerRule.id];
  const otherLeaseRuleIds = [otherLeasedFrameRule.id, otherLeasedServiceWorkerRule.id];
  const sharedRules = [...sharedFrameRules, ...mobileUaRules];
  const siteRules = [leasedFrameRule, leasedServiceWorkerRule];
  const plan = buildSidePanelRuleUpdatePlan(currentLeaseRuleIds, sharedRules, siteRules);

  assert.deepEqual(
    plan.removeRuleIds,
    [...SIDE_PANEL_SHARED_RULE_IDS, ...currentLeaseRuleIds],
    'Side Panel install must remove only shared rule ids and the current panel lease ids.'
  );
  assert.equal(
    otherLeaseRuleIds.some((ruleId) => plan.removeRuleIds.includes(ruleId)),
    false,
    'Side Panel install must not remove another panel/window site lease.'
  );
  assert.equal(
    SIDE_PANEL_RULE_IDS.some((ruleId) => currentLeaseRuleIds.includes(ruleId)),
    false,
    'Dynamic Side Panel lease ids must not reuse legacy fixed host-specific ids.'
  );
  assert.deepEqual(
    plan.addRules.map((rule) => rule.id),
    [...sharedRules, ...siteRules].map((rule) => rule.id),
    'Side Panel install must add the planned shared rules and current site rules.'
  );
}

function assertFrameFallbackRules(frameRules) {
  // DNR No-Tab Fallback Contract (Guard the tabIds [-1] rules that keep extension-initiated iframe document requests matched by Chrome DNR.)
  const fallbackRules = frameRules.filter((rule) => rule.condition?.tabIds?.includes(-1));
  assert.equal(fallbackRules.length, 2, 'Frame compatibility rules must include both no-tab fallback rules.');
  assert.equal(fallbackRules.some((rule) => rule.id === FRAME_COMPAT_RULE_IDS[1]), true, 'Frame tab fallback rule must exist.');
  assert.equal(fallbackRules.some((rule) => rule.id === FRAME_COMPAT_RULE_IDS[2]), true, 'Frame origin fallback rule must exist.');
}

function assertServiceWorkerBlockRules(parsedUrl) {
  // DNR Service Worker Block Gate (Ensure the /sw.js block rule is only emitted for no-SW navigation policy paths.)
  const disabledRules = buildServiceWorkerBlockRules(parsedUrl, false);
  const enabledRules = buildServiceWorkerBlockRules(parsedUrl, true);

  assert.deepEqual(disabledRules, [], 'Service worker block rule must be absent when shouldBlockServiceWorker=false.');
  assert.equal(enabledRules.length, 1, 'Service worker block rule must be present when shouldBlockServiceWorker=true.');
  assert.equal(enabledRules[0].id, SERVICE_WORKER_BLOCK_RULE_IDS[0], 'Service worker block rule must use the reserved rule ID.');
  assert.deepEqual(enabledRules[0].condition.tabIds, [-1], 'Service worker block rule must keep the no-tab fallback scope.');
  assert.equal(enabledRules[0].action.type, 'block', 'Service worker rule must block matching scripts.');
}

function verifyServiceWorkerMessageRouter() {
  // Service Worker Message Router Regression Set (Keep runtime message family ownership explicit after routing vocabulary leaves the worker adapter.)
  assert.equal(isSidePanelStateMessage('REGISTER_SIDE_PANEL_INSTANCE'), true, 'Side panel registration must route to state handling.');
  assert.equal(isSidePanelStateMessage('OPEN_WEB_URL'), false, 'Web URL opening must not route to state handling.');
  assert.equal(isCaptureMessage('CAPTURE_SELECTION'), true, 'Selection capture must route to capture handling.');
  assert.equal(isNavigationMessage('PREPARE_SIDE_PANEL_FRAME'), true, 'Side Panel frame preparation must route to navigation handling.');
  assert.equal(isNavigationMessage('MATCH_SITE_BLACKLIST_POLICY'), true, 'Legacy policy alias must keep routing to navigation handling.');
  assert.equal(isDiagnosticsMessage('DIAGNOSE_SIDE_PANEL_URL'), true, 'Diagnosis requests must route to diagnostics handling.');
  assert.equal(isDiagnosticsMessage('CAPTURE_SELECTION'), false, 'Capture requests must not route to diagnostics handling.');
}

function verifySidePanelAppStateSync() {
  // Side Panel App State Sync Regression Set (Keep BroadcastChannel payload shape, source filtering, unsubscribe behavior, and close semantics stable outside sidepanel.js.)
  const fakeChannels = [];
  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.listeners = new Set();
      this.messages = [];
      this.closed = false;
      fakeChannels.push(this);
    }

    addEventListener(type, listener) {
      if (type === 'message') {
        this.listeners.add(listener);
      }
    }

    postMessage(message) {
      this.messages.push(message);
    }

    close() {
      this.closed = true;
    }

    dispatch(message) {
      for (const listener of this.listeners) {
        listener({ data: message });
      }
    }
  }

  const sync = createSidePanelAppStateSync({
    BroadcastChannelCtor: FakeBroadcastChannel,
    createInstanceId: () => 'panel-a'
  });
  const receivedMessages = [];
  const unsubscribe = sync.subscribe((message) => receivedMessages.push(message));

  sync.broadcast(APP_STATE_BOOKMARKS_CHANGED);
  assert.deepEqual(
    fakeChannels[0].messages,
    [{ source: 'panel-a', type: APP_STATE_BOOKMARKS_CHANGED }],
    'App state sync must publish domain invalidations with the current Side Panel source id.'
  );

  fakeChannels[0].dispatch({ source: 'panel-a', type: APP_STATE_CAPTURES_CHANGED });
  assert.deepEqual(receivedMessages, [], 'App state sync must ignore messages emitted by the same Side Panel instance.');

  fakeChannels[0].dispatch({ source: 'panel-b', type: APP_STATE_CAPTURES_CHANGED });
  assert.deepEqual(
    receivedMessages,
    [{ source: 'panel-b', type: APP_STATE_CAPTURES_CHANGED }],
    'App state sync must deliver domain invalidations from other Side Panel instances.'
  );

  unsubscribe();
  fakeChannels[0].dispatch({ source: 'panel-c', type: APP_STATE_CAPTURES_CHANGED });
  assert.equal(receivedMessages.length, 1, 'App state sync unsubscribe must stop future invalidation delivery.');

  sync.close();
  sync.broadcast(APP_STATE_BOOKMARKS_CHANGED);
  assert.equal(fakeChannels[0].closed, true, 'App state sync close() must close the underlying BroadcastChannel.');
  assert.equal(fakeChannels[0].messages.length, 1, 'App state sync close() must stop outgoing invalidations.');
}

async function verifySidePanelPersistedState() {
  // Side Panel Persisted State Regression Set (Keep app-state normalization, partial page-state saves, and domain invalidation publication outside sidepanel.js.)
  const publishedChanges = [];
  const savedBookmarkBatches = [];
  const savedNotes = [];
  const deletedNotes = [];
  const savedPageStates = [];
  const facade = createSidePanelPersistedState({
    publishChange: (type) => publishedChanges.push(type),
    getCurrentPageState: () => ({ viewerUrl: 'https://current.example/page', viewerUaMode: 'mobile' }),
    repository: {
      async loadBookmarkRecords() {
        return [
          { id: 'late', title: 'Late', url: 'https://late.example/#hash', sortIndex: 2, openMode: 'unknown', lastOpenedAt: '2024-04-01T00:00:00.000Z' },
          { id: 'early', title: 'Early', url: 'https://early.example/', sortIndex: 1, openMode: 'openInSideWindow' }
        ];
      },
      async loadCaptureRecords() {
        return [
          { id: 'old', text: ' old   text ', createdAt: '2024-01-01T00:00:00.000Z' },
          { id: 'new', text: ' new   text ', createdAt: '2024-01-02T00:00:00.000Z' }
        ];
      },
      async loadNoteRecords() {
        return [{ key: 'https://note.example/', value: 'draft' }];
      },
      async loadPageStateRecord() {
        return { viewerUrl: 'https://stored.example/', viewerUaMode: 'desktop' };
      },
      async saveBookmarkRecords(records) {
        savedBookmarkBatches.push(records);
      },
      async saveNoteRecord(record) {
        savedNotes.push(record);
      },
      async deleteNoteRecord(key) {
        deletedNotes.push(key);
      },
      async savePageStateRecord(record) {
        savedPageStates.push(record);
      }
    }
  });

  const loaded = await facade.loadAppState();
  assert.deepEqual(
    loaded.bookmarks.map((bookmark) => bookmark.id),
    ['early', 'late'],
    'Persisted state must load bookmarks in rail sort order.'
  );
  assert.equal(loaded.bookmarks[1].openMode, 'sidePanel', 'Persisted state must normalize unknown bookmark open modes to sidePanel.');
  assert.equal(loaded.bookmarks[1].lastOpenedAt, '2024-04-01T00:00:00.000Z', 'Persisted state must keep bookmark last-opened timestamps for recent-first dock projection.');
  assert.deepEqual(
    loaded.captures.map((capture) => capture.id),
    ['new', 'old'],
    'Persisted state must load captures newest-first.'
  );
  assert.equal(loaded.captures[0].text, 'new text', 'Persisted state must compact capture text during normalization.');
  assert.deepEqual(loaded.notesByUrl, { 'https://note.example/': 'draft' }, 'Persisted state must project notes into the URL-keyed draft map.');
  assert.deepEqual(loaded.pageState, { viewerUrl: 'https://stored.example/', viewerUaMode: 'desktop' }, 'Persisted state must normalize stored viewer state.');

  await facade.saveBookmarks([{ title: 'Saved', url: 'https://saved.example/', openMode: 'bad-mode', lastOpenedAt: '2024-05-01T00:00:00.000Z' }]);
  assert.equal(savedBookmarkBatches[0][0].sortIndex, 0, 'Persisted state must save bookmarks with explicit rail sort indexes.');
  assert.equal(savedBookmarkBatches[0][0].openMode, 'sidePanel', 'Persisted state must normalize saved bookmark open modes.');
  assert.equal(savedBookmarkBatches[0][0].lastOpenedAt, '2024-05-01T00:00:00.000Z', 'Persisted state must save bookmark last-opened timestamps without dropping recency metadata.');

  await facade.saveNote('https://saved.example/', '  note body  ');
  assert.equal(savedNotes[0].key, 'https://saved.example/', 'Persisted state must save notes under the caller-provided key.');
  assert.equal(savedNotes[0].value, '  note body  ', 'Persisted state must preserve note body text exactly.');

  await facade.deleteNote('https://saved.example/');
  assert.deepEqual(deletedNotes, ['https://saved.example/'], 'Persisted state must delete notes through the repository key.');

  await facade.savePageState({ viewerUaMode: 'desktop' });
  assert.equal(savedPageStates[0].viewerUrl, 'https://current.example/page', 'Persisted state must keep current viewerUrl when only viewerUaMode is overridden.');
  assert.equal(savedPageStates[0].viewerUaMode, 'desktop', 'Persisted state must save the overridden viewerUaMode.');
  assert.equal(typeof savedPageStates[0].updatedAt, 'string', 'Persisted state must stamp saved page state records.');

  assert.deepEqual(
    publishedChanges,
    [
      APP_STATE_BOOKMARKS_CHANGED,
      APP_STATE_NOTES_CHANGED,
      APP_STATE_NOTES_CHANGED,
      APP_STATE_PAGE_STATE_CHANGED
    ],
    'Persisted state must publish the matching domain invalidation after each durable write.'
  );

  const initialBookmarks = buildDefaultInitialBookmarkRecords();
  assert.deepEqual(
    initialBookmarks.map((bookmark) => [bookmark.title, bookmark.url, bookmark.openMode]),
    [
      ['Google', 'https://www.google.com/', 'sidePanel'],
      ['Gmail', 'https://mail.google.com/', 'openInSideWindow'],
      ['Keep', 'https://keep.google.com/', 'openInSideWindow'],
      ['Outlook', 'https://outlook.live.com/', 'noSwReload'],
      ['Gemini', 'https://gemini.google.com/', 'sidePanel'],
      ['ChatGPT', 'https://chatgpt.com/', 'sidePanel']
    ],
    'Initial bookmark seed must keep the curated first-run services and open modes.'
  );
  assert.deepEqual(
    initialBookmarks.map((bookmark) => bookmark.sortIndex),
    DEFAULT_INITIAL_BOOKMARKS.map((_bookmark, index) => index),
    'Initial bookmark seed must preserve the requested rail order.'
  );
  // Preset Bookmark Icon Contract (Keep first-run Bookmark Rail icons packaged locally and resolved by name so actual image files can be replaced freely.)
  const expectedInitialBookmarkIconNames = ['google', 'gmail', 'keep', 'outlook', 'gemini', 'chatgpt'];
  const sourceBookmarkIconFiles = getBookmarkIconAssetFiles('assets/bookmark-icons');
  const distBookmarkIconIndex = readJson(join('dist', 'assets', 'bookmark-icons', 'index.json'));
  assert.deepEqual(
    expectedInitialBookmarkIconNames.map((iconName) => getMatchingBookmarkIconFileName(sourceBookmarkIconFiles, iconName) !== ''),
    [true, true, true, true, true, true],
    'Initial bookmark icon assets must include one file matching each default Bookmark name.'
  );
  assert.deepEqual(
    distBookmarkIconIndex.files,
    sourceBookmarkIconFiles,
    'Built bookmark icon index must mirror the source bookmark icon filenames exactly.'
  );
  assert.deepEqual(
    initialBookmarks.map((bookmark) => bookmark.faviconUrl),
    ['', '', '', '', '', ''],
    'Initial bookmark seed must not persist packaged preset icon paths as Bookmark faviconUrl fallbacks.'
  );
  for (const iconFile of sourceBookmarkIconFiles) {
    assertFileExists(join('assets', 'bookmark-icons', iconFile));
    assertFileExists(join('dist', 'assets', 'bookmark-icons', iconFile));
  }

  const presetIconBlob = new Blob(['<svg viewBox="0 0 1 1"></svg>'], { type: 'image/svg+xml' });
  const loadedPresetIconNames = [];
  const seededIconRecords = [];
  const presetIconChanges = [];
  const seededIconResult = await writeDefaultInitialBookmarkIconCacheRecords(initialBookmarks, {
    loadPackagedBookmarkIconBlob: async (iconName) => {
      loadedPresetIconNames.push(iconName);
      return presetIconBlob;
    },
    publishChange: (type) => presetIconChanges.push(type),
    iconCache: {
      async hasRecord() {
        return false;
      },
      async writeRecordWithOptions(key, blob, sourceUrl, options) {
        seededIconRecords.push({ key, blob, sourceUrl, options });
      },
      dataUrlToBlob,
      isSupportedBookmarkIconBlob,
      isSupportedLegacyBookmarkIconBlob
    }
  });
  assert.deepEqual(seededIconResult, { candidateCount: 6, writtenCount: 6, failedCount: 0 }, 'Initial bookmark icon seed must write every packaged preset icon into the icon store.');
  assert.deepEqual(loadedPresetIconNames, expectedInitialBookmarkIconNames, 'Initial bookmark icon seed must resolve packaged assets by default Bookmark icon name.');
  assert.deepEqual(
    seededIconRecords.map((record) => [record.key, record.sourceUrl, record.blob.type, record.options]),
    initialBookmarks.map((bookmark) => [getBookmarkIconCacheKey(bookmark), '', 'image/svg+xml', { broadcast: false }]),
    'Initial bookmark icon seed must persist SVG blobs by Bookmark cache key without local asset paths as sourceUrl.'
  );
  assert.deepEqual(presetIconChanges, [APP_STATE_ICONS_CHANGED], 'Initial bookmark icon seed must publish one icon-domain invalidation after batch writes.');

  const userOwnedInitialBookmarkIconResult = await writeDefaultInitialBookmarkIconCacheRecords([
    { ...initialBookmarks[0], faviconUrl: 'https://www.google.com/favicon.ico' },
    { ...initialBookmarks[1], faviconUrl: 'assets/bookmark-icons/Gmail.png' },
    { ...initialBookmarks[2], url: 'https://user-edited.example/' }
  ], {
    loadPackagedBookmarkIconBlob: async () => presetIconBlob,
    publishChange: (type) => presetIconChanges.push(type),
    iconCache: {
      async hasRecord() {
        return false;
      },
      async writeRecordWithOptions(key, blob, sourceUrl, options) {
        seededIconRecords.push({ key, blob, sourceUrl, options });
      },
      dataUrlToBlob,
      isSupportedBookmarkIconBlob,
      isSupportedLegacyBookmarkIconBlob
    }
  });
  assert.deepEqual(userOwnedInitialBookmarkIconResult, { candidateCount: 0, writtenCount: 0, failedCount: 0 }, 'Initial bookmark icon seed must not apply default rules to already-owned Bookmark records.');
}

async function verifySidePanelBookmarkIconCache() {
  // Side Panel Bookmark Icon Cache Regression Set (Keep favicon object URL hydration, repository writes, removal invalidations, and legacy data URL import rules outside sidepanel.js.)
  const blob = new Blob(['icon'], { type: 'image/png' });
  const objectUrls = {};
  const savedIconRecords = [];
  const deletedIconKeys = [];
  const loadedIconRecordKeys = [];
  const publishedChanges = [];
  const refreshed = [];
  const urlEvents = [];
  const cache = createSidePanelBookmarkIconCache({
    getBookmarks: () => [
      { url: 'https://example.test/page#one', faviconUrl: 'https://example.test/favicon.png' },
      { url: 'https://missing.test/page', faviconUrl: 'https://missing.test/favicon.png' },
      { url: 'https://preset.test/page', faviconUrl: 'assets/bookmark-icons/preset.icon' }
    ],
    getObjectUrlMap: () => objectUrls,
    publishChange: (type) => publishedChanges.push(type),
    refreshUi: () => refreshed.push('refresh'),
    URLImpl: {
      createObjectURL(value) {
        const objectUrl = `blob:${value.type}:${urlEvents.length}`;
        urlEvents.push(['create', objectUrl]);
        return objectUrl;
      },
      revokeObjectURL(objectUrl) {
        urlEvents.push(['revoke', objectUrl]);
      }
    },
    repository: {
      async loadIconRecords() {
        return [
          { key: 'https://example.test/page', blob },
          { key: 'https://inactive.test/page', blob }
        ];
      },
      async loadIconRecord(key) {
        loadedIconRecordKeys.push(key);
        return key === 'https://missing.test/page' ? { key, blob } : null;
      },
      async saveIconRecord(record) {
        savedIconRecords.push(record);
      },
      async deleteIconRecord(key) {
        deletedIconKeys.push(key);
      }
    }
  });

  assert.equal(
    getBookmarkIconCacheKey({ url: 'https://example.test/page#fragment' }),
    'https://example.test/page',
    'Bookmark icon cache keys must ignore URL fragments.'
  );

  await cache.hydrateObjectUrls();
  assert.equal(objectUrls['https://example.test/page'].startsWith('blob:image/png:'), true, 'Bookmark icon cache must hydrate active cached blobs into object URLs.');
  assert.equal(objectUrls['https://inactive.test/page'], undefined, 'Bookmark icon cache must ignore inactive cached icon records.');

  await cache.cache({ url: 'https://missing.test/page', faviconUrl: 'https://missing.test/favicon.png' });
  assert.equal(refreshed.length, 1, 'Bookmark icon cache must refresh UI after hydrating a cached icon on demand.');
  await cache.cache({ url: 'https://preset.test/page', faviconUrl: 'assets/bookmark-icons/preset.icon' });
  assert.equal(loadedIconRecordKeys.includes('https://preset.test/page'), false, 'Bookmark icon cache must render packaged preset icons directly without repository hydration.');

  await cache.writeRecord('https://saved.test/page', blob, 'https://saved.test/favicon.png');
  assert.equal(savedIconRecords[0].key, 'https://saved.test/page', 'Bookmark icon cache must save normalized icon records through the repository.');
  assert.equal(publishedChanges[0], APP_STATE_ICONS_CHANGED, 'Bookmark icon cache must publish icon invalidations after normal writes.');

  await cache.removeCache({ url: 'https://example.test/page#other' });
  assert.deepEqual(deletedIconKeys, ['https://example.test/page'], 'Bookmark icon cache removal must use comparable URL keys.');
  assert.equal(publishedChanges.at(-1), APP_STATE_ICONS_CHANGED, 'Bookmark icon cache removal must publish icon invalidations.');

  cache.cleanupObjectUrls();
  assert.equal(Object.keys(objectUrls).length, 0, 'Bookmark icon cache cleanup must revoke every session object URL.');

  const decodedBlob = dataUrlToBlob('data:image/png;base64,aWNvbg==');
  assert.equal(decodedBlob.type, 'image/png', 'Legacy data URL decode must preserve content type.');
  assert.equal(isSupportedLegacyBookmarkIconBlob(decodedBlob), true, 'Legacy icon import must accept supported image blobs within the cache size limit.');
}

function verifySidePanelBookmarkDialogController() {
  // Side Panel Bookmark Dialog Controller Regression Set (Keep add/edit field projection, openMode radio state, close cleanup, and form message tone outside sidepanel.js.)
  const focusEvents = [];
  const state = { editingBookmarkId: 'previous' };
  const elements = {
    bookmarkDialog: {
      open: false,
      showEvents: 0,
      closeEvents: 0,
      showModal() {
        this.open = true;
        this.showEvents += 1;
      },
      close() {
        this.open = false;
        this.closeEvents += 1;
      }
    },
    bookmarkDialogTitle: { textContent: '' },
    bookmarkNameInput: createFakeInput('name'),
    bookmarkUrlInput: createFakeInput('url'),
    confirmBookmarkButton: { textContent: '' },
    bookmarkFormMessage: { textContent: '', dataset: {} },
    bookmarkOpenModeInputs: [
      { value: 'sidePanel', checked: false },
      { value: 'openInSideWindow', checked: false },
      { value: 'noSwReload', checked: false }
    ],
    bookmarkUaModeInputs: [
      { value: 'mobile', checked: false },
      { value: 'desktop', checked: false }
    ]
  };
  const controller = createSidePanelBookmarkDialogController({
    state,
    elements,
    translate: (key) => `translated:${key}`
  });

  controller.openAddDialog('https://example.test/');
  assert.equal(state.editingBookmarkId, '', 'Bookmark dialog controller must clear edit state for add dialogs.');
  assert.equal(elements.bookmarkDialogTitle.textContent, 'translated:addBookmark', 'Bookmark dialog controller must render the add title.');
  assert.equal(elements.bookmarkUrlInput.value, 'https://example.test/', 'Bookmark dialog controller must seed the add URL field.');
  assert.equal(controller.getSelectedOpenMode(), 'sidePanel', 'Bookmark dialog controller must default add dialogs to Side Panel mode.');
  assert.equal(controller.getSelectedUaMode(), 'mobile', 'Bookmark dialog controller must default add dialogs to Mobile UA mode.');
  assert.equal(focusEvents.at(-1), 'url:select', 'Bookmark dialog controller must focus and select the URL field for add dialogs.');

  controller.openEditDialog({
    id: 'bookmark-a',
    title: 'Gmail',
    url: 'https://mail.google.com/',
    openMode: 'openInSideWindow',
    uaMode: 'desktop'
  });
  assert.equal(state.editingBookmarkId, 'bookmark-a', 'Bookmark dialog controller must store the edited Bookmark id.');
  assert.equal(elements.bookmarkNameInput.value, 'Gmail', 'Bookmark dialog controller must populate the edit name field.');
  assert.equal(controller.getSelectedOpenMode(), 'openInSideWindow', 'Bookmark dialog controller must project the edited Bookmark openMode.');
  assert.equal(controller.getSelectedUaMode(), 'desktop', 'Bookmark dialog controller must project the edited Bookmark uaMode.');
  assert.equal(focusEvents.at(-1), 'name:select', 'Bookmark dialog controller must focus and select the name field for edit dialogs.');

  controller.setFormMessage('Bad URL', 'error');
  assert.equal(elements.bookmarkFormMessage.textContent, 'Bad URL', 'Bookmark dialog controller must update form helper text.');
  assert.equal(elements.bookmarkFormMessage.dataset.tone, 'error', 'Bookmark dialog controller must update form helper tone.');
  controller.setSelectedOpenMode('unknown-mode');
  assert.equal(controller.getSelectedOpenMode(), 'sidePanel', 'Bookmark dialog controller must normalize unknown openMode values.');
  controller.setSelectedUaMode('unknown-mode');
  assert.equal(controller.getSelectedUaMode(), 'mobile', 'Bookmark dialog controller must normalize unknown uaMode values.');

  controller.close();
  assert.equal(state.editingBookmarkId, '', 'Bookmark dialog controller close() must clear edit state.');
  assert.equal(elements.bookmarkDialog.open, false, 'Bookmark dialog controller close() must close the dialog element.');

  function createFakeInput(id) {
    return {
      value: '',
      focus() {
        focusEvents.push(`${id}:focus`);
      },
      select() {
        focusEvents.push(`${id}:select`);
      }
    };
  }
}

function verifySidePanelBookmarkRecords() {
  // Side Panel Bookmark Records Regression Set (Keep durable Bookmark construction, URL de-duplication, edit merging, and removal projections stable outside sidepanel.js.)
  const builtBookmark = buildBookmarkRecord({
    id: 'bookmark-new',
    name: '  Gmail  ',
    url: 'https://mail.google.com/mail/u/0/#inbox',
    openMode: 'openInSideWindow',
    meta: { title: 'Mail', faviconUrl: '' },
    createdAt: '2024-01-02T03:04:05.000Z'
  });
  assert.equal(builtBookmark.title, 'Gmail', 'Bookmark record builder must prefer a compact user-provided name.');
  assert.equal(builtBookmark.faviconUrl, 'https://mail.google.com/favicon.ico', 'Bookmark record builder must fall back to the page origin favicon.');
  assert.equal(builtBookmark.openMode, 'openInSideWindow', 'Bookmark record builder must normalize persisted openMode values.');
  assert.equal(builtBookmark.lastOpenedAt, '', 'Bookmark record builder must initialize last-opened recency metadata without inventing an open event.');

  const existingBookmark = {
    id: 'bookmark-existing',
    title: 'Old Gmail',
    url: builtBookmark.url,
    faviconUrl: 'https://mail.google.com/old.ico',
    openMode: 'sidePanel',
    createdAt: '2023-01-01T00:00:00.000Z',
    lastOpenedAt: '2024-03-01T00:00:00.000Z'
  };
  const saved = applySavedBookmark([existingBookmark], builtBookmark);
  assert.equal(saved.bookmarks.length, 1, 'Bookmark save projection must replace an existing URL instead of duplicating it.');
  assert.equal(saved.savedBookmark.id, 'bookmark-existing', 'Bookmark save projection must preserve identity when replacing an existing URL.');
  assert.equal(saved.savedBookmark.title, 'Gmail', 'Bookmark save projection must apply the new record fields.');
  assert.equal(saved.savedBookmark.lastOpenedAt, '2024-03-01T00:00:00.000Z', 'Bookmark save projection must preserve the existing last-opened stamp when the new record does not provide one.');

  const editedBookmark = {
    ...builtBookmark,
    id: 'ignored-id',
    title: 'Gmail Edited',
    createdAt: '2025-01-01T00:00:00.000Z'
  };
  const updated = applyUpdatedBookmark(saved.bookmarks, 'bookmark-existing', editedBookmark);
  assert.equal(updated?.previousBookmark.id, 'bookmark-existing', 'Bookmark update projection must expose the previous record for cache cleanup.');
  assert.equal(updated?.savedBookmark.id, 'bookmark-existing', 'Bookmark update projection must preserve the edited Bookmark id.');
  assert.equal(updated?.savedBookmark.createdAt, '2024-01-02T03:04:05.000Z', 'Bookmark update projection must preserve the existing creation timestamp.');
  assert.equal(updated?.savedBookmark.lastOpenedAt, '2024-03-01T00:00:00.000Z', 'Bookmark update projection must preserve the prior last-opened stamp when the edit payload has no newer value.');
  assert.equal(applyUpdatedBookmark(saved.bookmarks, 'missing', editedBookmark), null, 'Bookmark update projection must return null when the edited id no longer exists.');

  const removed = removeBookmarkById(saved.bookmarks, 'bookmark-existing');
  assert.equal(removed.removedBookmark?.id, 'bookmark-existing', 'Bookmark removal projection must return the removed record.');
  assert.deepEqual(removed.bookmarks, [], 'Bookmark removal projection must filter the removed Bookmark from the rail.');
}

function verifySidePanelBookmarkMenuController() {
  // Side Panel Bookmark Menu Controller Regression Set (Keep context-menu placement, active Bookmark id, close cleanup, and keyboard-open focus outside sidepanel.js.)
  const closeSettingsEvents = [];
  const dismissLayerEvents = [];
  const focusEvents = [];
  const firstButton = {
    id: 'edit',
    focus() {
      focusEvents.push(this.id);
    }
  };
  const menu = {
    hidden: true,
    dataset: {},
    style: {},
    getBoundingClientRect() {
      return { width: 120, height: 80 };
    },
    querySelector(selector) {
      return selector === 'button:not(:disabled)' ? firstButton : null;
    }
  };
  const controller = createSidePanelBookmarkMenuController({
    menu,
    closeSettingsMenu: () => closeSettingsEvents.push('close-settings'),
    syncViewerMenuDismissLayer: () => dismissLayerEvents.push('sync'),
    viewport: () => ({ width: 300, height: 220 }),
    requestAnimationFrameImpl: (callback) => callback()
  });

  controller.openAt({ bookmarkId: 'bookmark-a', x: 260, y: 200 });
  assert.equal(menu.hidden, false, 'Bookmark menu controller openAt() must reveal the menu.');
  assert.equal(menu.dataset.bookmarkId, 'bookmark-a', 'Bookmark menu controller openAt() must store the active Bookmark id.');
  assert.equal(menu.style.left, '172px', 'Bookmark menu controller must clamp menu left position inside the viewport.');
  assert.equal(menu.style.top, '132px', 'Bookmark menu controller must clamp menu top position inside the viewport.');
  assert.deepEqual(closeSettingsEvents, ['close-settings'], 'Bookmark menu controller must close settings before opening the Bookmark menu.');

  const anchor = {
    getBoundingClientRect() {
      return { left: 24, bottom: 40 };
    }
  };
  controller.openForElement(anchor, 'bookmark-b');
  assert.equal(menu.dataset.bookmarkId, 'bookmark-b', 'Bookmark menu controller openForElement() must update the active Bookmark id.');
  assert.equal(menu.style.left, '24px', 'Bookmark menu controller openForElement() must use the anchor left coordinate.');
  assert.equal(menu.style.top, '44px', 'Bookmark menu controller openForElement() must place the menu below the anchor.');
  assert.deepEqual(focusEvents, ['edit'], 'Bookmark menu controller openForElement() must focus the first command.');

  const pointerEvent = createFakePointerEvent(48, 64);
  controller.openFromPointerEvent(pointerEvent, 'bookmark-c');
  assert.equal(pointerEvent.defaultPrevented, true, 'Bookmark menu controller must suppress the browser context menu for pointer opens.');
  assert.equal(pointerEvent.propagationStopped, true, 'Bookmark menu controller must stop pointer contextmenu propagation.');
  assert.equal(controller.getBookmarkId(), 'bookmark-c', 'Bookmark menu controller getBookmarkId() must expose the active Bookmark id.');

  controller.close();
  assert.equal(menu.hidden, true, 'Bookmark menu controller close() must hide the menu.');
  assert.equal(menu.dataset.bookmarkId, '', 'Bookmark menu controller close() must clear the active Bookmark id.');
  assert.equal(dismissLayerEvents.length >= 1, true, 'Bookmark menu controller must resync the viewer dismiss layer during visibility changes.');

  function createFakePointerEvent(clientX, clientY) {
    return {
      clientX,
      clientY,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      }
    };
  }
}

function verifySidePanelBookmarkOrder() {
  // Side Panel Bookmark Order Regression Set (Keep Bookmark Rail reorder index math stable outside sidepanel.js and independent from DOM drag events.)
  const bookmarks = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B' },
    { id: 'c', title: 'C' },
    { id: 'd', title: 'D' }
  ];

  assert.deepEqual(
    reorderBookmarkRailItems(bookmarks, 'a', 'c', 'after')?.map((bookmark) => bookmark.id),
    ['b', 'c', 'a', 'd'],
    'Bookmark order helper must move a dragged item after the target.'
  );
  assert.deepEqual(
    reorderBookmarkRailItems(bookmarks, 'd', 'b', 'before')?.map((bookmark) => bookmark.id),
    ['a', 'd', 'b', 'c'],
    'Bookmark order helper must move a dragged item before the target.'
  );
  assert.deepEqual(
    bookmarks.map((bookmark) => bookmark.id),
    ['a', 'b', 'c', 'd'],
    'Bookmark order helper must not mutate the original Bookmark array.'
  );
  assert.equal(
    reorderBookmarkRailItems(bookmarks, 'missing', 'b', 'before'),
    null,
    'Bookmark order helper must return null when the dragged Bookmark id does not exist.'
  );
  assert.equal(
    reorderBookmarkRailItems(bookmarks, 'b', 'b', 'after'),
    null,
    'Bookmark order helper must return null when dragged and target Bookmark ids are the same.'
  );
}

function verifySidePanelBookmarkRecency() {
  // Side Panel Bookmark Recency Regression Set (Keep the visible dock recent-first without mutating the persisted manual order used by the full Bookmark menu.)
  const bookmarks = [
    { id: 'manual-a', title: 'Manual A', sortIndex: 0, createdAt: '2024-01-01T00:00:00.000Z', lastOpenedAt: '' },
    { id: 'recent-b', title: 'Recent B', sortIndex: 1, createdAt: '2024-01-02T00:00:00.000Z', lastOpenedAt: '2024-02-02T00:00:00.000Z' },
    { id: 'recent-c', title: 'Recent C', sortIndex: 2, createdAt: '2024-01-03T00:00:00.000Z', lastOpenedAt: '2024-02-03T00:00:00.000Z' }
  ];

  assert.deepEqual(
    sortBookmarksByRecent(bookmarks).map((bookmark) => bookmark.id),
    ['recent-c', 'recent-b', 'manual-a'],
    'Bookmark recency helper must project the bottom dock in newest-opened order.'
  );
  assert.deepEqual(
    bookmarks.map((bookmark) => bookmark.id),
    ['manual-a', 'recent-b', 'recent-c'],
    'Bookmark recency helper must not mutate the persisted manual-order array.'
  );

  const touched = touchBookmarkLastOpened(bookmarks, 'manual-a', '2024-03-01T00:00:00.000Z');
  assert.deepEqual(
    touched?.bookmarks.map((bookmark) => bookmark.id),
    ['manual-a', 'recent-b', 'recent-c'],
    'Bookmark recency touch must keep the stored array order for the full Bookmark menu.'
  );
  assert.equal(touched?.touchedBookmark.lastOpenedAt, '2024-03-01T00:00:00.000Z', 'Bookmark recency touch must stamp the opened Bookmark.');
  assert.equal(bookmarks[0].lastOpenedAt, '', 'Bookmark recency touch must not mutate the original Bookmark object.');
  assert.equal(touchBookmarkLastOpened(bookmarks, 'missing'), null, 'Bookmark recency touch must return null when the opened Bookmark id is stale.');
}

async function verifySidePanelBookmarkRailDragController() {
  // Side Panel Bookmark Rail Drag Controller Regression Set (Keep drag state, hover classes, drop position, and reorder dispatch outside sidepanel.js.)
  const previousElement = globalThis.Element;
  const previousNode = globalThis.Node;
  const reorderEvents = [];
  try {
    class FakeNode {}
    class FakeElement extends FakeNode {
      constructor(id, rect = { left: 0, width: 40 }) {
        super();
        this.dataset = { bookmarkId: id };
        this.rect = rect;
        this.classList = createFakeClassList();
      }

      closest(selector) {
        return selector === '.bookmark-rail-item' ? this : null;
      }

      getBoundingClientRect() {
        return this.rect;
      }
    }

    globalThis.Element = FakeElement;
    globalThis.Node = FakeNode;

    const itemA = new FakeElement('a', { left: 10, width: 40 });
    const itemB = new FakeElement('b', { left: 80, width: 40 });
    const railList = {
      contains(node) {
        return node === itemA || node === itemB;
      },
      querySelectorAll(selector) {
        return selector === '.bookmark-rail-item' ? [itemA, itemB] : [];
      }
    };
    const controller = createSidePanelBookmarkRailDragController({
      railList,
      async reorderBookmarks(draggedBookmarkId, targetBookmarkId, position) {
        reorderEvents.push([draggedBookmarkId, targetBookmarkId, position]);
      }
    });

    const dragStartEvent = createFakeDragEvent({ currentTarget: itemA });
    controller.handleDragStart(dragStartEvent, 'a');
    assert.equal(itemA.classList.contains('is-dragging'), true, 'Bookmark rail drag controller must mark the dragged item.');
    assert.equal(dragStartEvent.dataTransfer.values['text/plain'], 'a', 'Bookmark rail drag controller must store the dragged Bookmark id in dataTransfer.');

    const dragOverBefore = createFakeDragEvent({ target: itemB, clientX: 90 });
    controller.handleDragOver(dragOverBefore);
    assert.equal(dragOverBefore.defaultPrevented, true, 'Bookmark rail drag controller must prevent default for valid drop targets.');
    assert.equal(itemB.classList.contains('drop-before'), true, 'Bookmark rail drag controller must mark before drops left of the midpoint.');

    const dragOverAfter = createFakeDragEvent({ target: itemB, clientX: 120 });
    controller.handleDragOver(dragOverAfter);
    assert.equal(itemB.classList.contains('drop-after'), true, 'Bookmark rail drag controller must mark after drops right of the midpoint.');
    assert.equal(itemB.classList.contains('drop-before'), false, 'Bookmark rail drag controller must clear stale before-drop styling.');

    await controller.handleDrop(createFakeDragEvent({ target: itemB, clientX: 120 }));
    assert.deepEqual(reorderEvents, [['a', 'b', 'after']], 'Bookmark rail drag controller must dispatch reorder with dragged id, target id, and drop position.');
    assert.equal(itemA.classList.contains('is-dragging'), false, 'Bookmark rail drag controller must clear drag styling after a drop.');
    assert.equal(itemB.classList.contains('drop-after'), false, 'Bookmark rail drag controller must clear drop styling after a drop.');

    controller.handleDragStart(createFakeDragEvent({ currentTarget: itemA }), 'a');
    controller.handleDragLeave(createFakeDragEvent({ relatedTarget: itemB }));
    assert.equal(itemA.classList.contains('is-dragging'), true, 'Bookmark rail drag controller must keep state when moving within the rail.');
    controller.handleDragEnd();
    assert.equal(itemA.classList.contains('is-dragging'), false, 'Bookmark rail drag controller handleDragEnd() must clear drag state.');
  } finally {
    globalThis.Element = previousElement;
    globalThis.Node = previousNode;
  }

  function createFakeClassList() {
    const values = new Set();
    return {
      add(value) {
        values.add(value);
      },
      remove(...items) {
        for (const item of items) values.delete(item);
      },
      contains(value) {
        return values.has(value);
      }
    };
  }

  function createFakeDragEvent(overrides = {}) {
    return {
      target: null,
      currentTarget: null,
      relatedTarget: null,
      clientX: 0,
      clientY: 0,
      defaultPrevented: false,
      dataTransfer: {
        dropEffect: '',
        effectAllowed: '',
        values: {},
        setData(type, value) {
          this.values[type] = value;
        },
        getData(type) {
          return this.values[type] || '';
        }
      },
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...overrides
    };
  }
}

function verifySidePanelTextUtilities() {
  // Side Panel Text Utilities Regression Set (Keep shared display text, comparable URL, host label, favicon fallback, and Bookmark initial behavior stable outside sidepanel.js.)
  assert.equal(compactText('  hello \n  world  '), 'hello world', 'Text utility compactText() must collapse repeated whitespace.');
  assert.equal(
    normalizeComparableUrl('https://example.test/path#fragment'),
    'https://example.test/path',
    'Text utility normalizeComparableUrl() must ignore URL fragments.'
  );
  assert.equal(
    buildFallbackFaviconUrl('https://example.test/path/page'),
    'https://example.test/favicon.ico',
    'Text utility buildFallbackFaviconUrl() must resolve /favicon.ico against the page origin.'
  );
  assert.equal(getBookmarkInitial('  side pilot  '), 'S', 'Text utility getBookmarkInitial() must use compact display text.');
  assert.equal(getBookmarkInitial(''), '#', 'Text utility getBookmarkInitial() must use # when no title exists.');
  assert.equal(
    getTopLevelHostLabel('https://a.b.example.co.uk/path', 'webpage'),
    'example.co.uk',
    'Text utility getTopLevelHostLabel() must preserve known second-level suffixes.'
  );
  assert.equal(
    getTopLevelHostLabel('not a url', 'webpage'),
    'webpage',
    'Text utility getTopLevelHostLabel() must return the caller fallback for invalid URLs.'
  );
}

function verifySidePanelNoteCaptureUtilities() {
  // Side Panel Note Capture Regression Set (Keep note-key derivation, note-to-capture conversion, inbox de-duping, and capture search stable outside sidepanel.js.)
  assert.equal(
    getActiveNoteKey({ url: 'https://example.test/page#section' }),
    'https://example.test/page',
    'Note capture helper must strip URL fragments from active note keys.'
  );
  assert.equal(getActiveNoteKey({ url: 'not a url' }), 'not a url', 'Note capture helper must keep invalid active-tab URLs as stable note keys.');

  const noteCapture = buildNoteCaptureRecord({
    id: 'note-1',
    text: 'Remember this',
    activeTab: { title: '', url: 'https://example.test/page' },
    fallbackTitle: 'Page note',
    createdAt: '2024-01-02T03:04:05.000Z'
  });
  assert.deepEqual(
    noteCapture,
    {
      id: 'note-1',
      kind: 'note',
      text: 'Remember this',
      title: 'Page note',
      url: 'https://example.test/page',
      createdAt: '2024-01-02T03:04:05.000Z'
    },
    'Note capture helper must build the capture inbox record from the active tab and fallback title.'
  );

  const merged = mergeCaptureIntoInbox([
    { id: 'old', text: 'Old item', createdAt: '2023-01-01T00:00:00.000Z' },
    { id: 'note-1', text: 'Duplicate', createdAt: '2023-01-02T00:00:00.000Z' }
  ], noteCapture, 2);
  assert.deepEqual(merged.map((capture) => capture.id), ['note-1', 'old'], 'Note capture helper must dedupe captures by id and keep newest items first.');
  assert.equal(captureMatchesQuery(noteCapture, 'remember'), true, 'Note capture helper must match capture text case-insensitively.');
  assert.equal(captureMatchesQuery(noteCapture, 'missing'), false, 'Note capture helper must reject unmatched capture queries.');
}

function verifySidePanelI18nUtilities() {
  // Side Panel I18n Utilities Regression Set (Keep placeholder substitution, Chrome locale normalization, and timestamp rendering stable outside sidepanel.js.)
  assert.equal(
    applyMessageSubstitutions('Open $BOOKMARK$ in $TARGET$', ['Gmail', 'Side Window']),
    'Open Gmail in Side Window',
    'I18n helper must replace Chrome-style named placeholders in order.'
  );
  assert.equal(
    applyMessageSubstitutions('Open $BOOKMARK$', undefined),
    'Open ',
    'I18n helper must remove unmatched placeholders instead of leaking tokens to the UI.'
  );
  assert.equal(getCurrentLocaleTag('zh_CN', 'en_US'), 'zh-CN', 'I18n helper must prefer explicit test locales.');
  assert.equal(getCurrentLocaleTag('', 'en_US'), 'en-US', 'I18n helper must normalize Chrome UI language underscores.');
  assert.equal(formatI18nDate('not-a-date', 'en-US'), '', 'I18n date formatter must return an empty string for invalid timestamps.');
  assert.match(
    formatI18nDate('2024-01-02T03:04:00.000Z', 'en-US'),
    /\d/,
    'I18n date formatter must produce a localized non-empty timestamp for valid dates.'
  );
}

async function verifySidePanelLocaleController() {
  // Side Panel Locale Controller Regression Set (Keep test-locale message loading, html lang projection, storage writes, and localized rerender fanout outside sidepanel.js.)
  const state = {
    testLocale: '',
    localeMessages: null,
    viewerUrl: ''
  };
  const storedRecords = [];
  const rendered = [];
  const documentElement = { lang: '' };
  const controller = createSidePanelLocaleController({
    state,
    chromeStorageLocal: {
      async set(record) {
        storedRecords.push(record);
      }
    },
    getUiLanguage: () => 'en_US',
    getLocaleResourceUrl: (path) => `chrome-extension://test/${path}`,
    async fetchImpl(url) {
      rendered.push(['fetch', url]);
      return {
        ok: true,
        async json() {
          return { ready: { message: 'Ready override' } };
        }
      };
    },
    documentElement,
    translate: (key) => `translated:${key}`,
    applyDocumentI18n: () => rendered.push(['applyDocumentI18n']),
    updateLocaleMenuState: () => rendered.push(['updateLocaleMenuState']),
    updateViewerUaDisplay: () => rendered.push(['updateViewerUaDisplay']),
    updateSettingsMenuState: () => rendered.push(['updateSettingsMenuState']),
    syncViewerUrlDisplay: (url) => rendered.push(['syncViewerUrlDisplay', url]),
    renderCurrentNote: () => rendered.push(['renderCurrentNote']),
    renderCaptures: () => rendered.push(['renderCaptures']),
    renderBookmarks: () => rendered.push(['renderBookmarks']),
    setViewerStatus: (text) => rendered.push(['viewerStatus', text]),
    setDropMessage: (text, tone = 'neutral') => rendered.push(['dropMessage', text, tone]),
    setSyncStatus: (text) => rendered.push(['syncStatus', text])
  });

  assert.equal(controller.getCurrentLocaleTag(), 'en-US', 'Locale controller must fall back to the Chrome UI language.');
  await controller.setTestLocale('zh_CN');
  assert.equal(state.testLocale, 'zh_CN', 'Locale controller must store the selected test locale in state.');
  assert.deepEqual(state.localeMessages, { ready: { message: 'Ready override' } }, 'Locale controller must load locale override messages from extension resources.');
  assert.deepEqual(storedRecords, [{ testLocale: 'zh_CN' }], 'Locale controller must persist the selected test locale to chrome.storage.local.');
  assert.equal(documentElement.lang, 'zh-CN', 'Locale controller must project the selected locale onto html lang.');
  assert.equal(
    rendered.some((event) => event[0] === 'viewerStatus' && event[1] === 'translated:waitingForLink'),
    true,
    'Locale controller must refresh idle viewer status when no page is open.'
  );
  assert.equal(
    rendered.some((event) => event[0] === 'syncViewerUrlDisplay' && event[1] === ''),
    true,
    'Locale controller must resync viewer URL chrome during localized rerenders.'
  );

  assert.equal(await controller.loadLocaleMessages(''), null, 'Locale controller must skip fetches when no test locale is selected.');
}

async function verifySidePanelLinkDropController() {
  // Side Panel Link Drop Controller Regression Set (Keep drop-zone styling, copy dropEffect, invalid drop status, and accidental page-drop blocking outside sidepanel.js.)
  const events = [];
  const dropZoneTargets = new Set(['drop-zone', 'drop-child']);
  const railTargets = new Set(['rail-item']);
  const classNames = new Set();
  let hasViewerUrl = false;
  const controller = createSidePanelLinkDropController({
    elements: {
      linkDropZone: {
        classList: {
          add: (name) => classNames.add(name),
          remove: (name) => classNames.delete(name)
        },
        contains: (target) => dropZoneTargets.has(target)
      },
      bookmarkRailList: {
        contains: (target) => railTargets.has(target)
      }
    },
    hasViewerUrl: () => hasViewerUrl,
    translate: (key) => `translated:${key}`,
    setDropMessage: (text, tone = 'neutral') => events.push(['dropMessage', text, tone]),
    openDroppedLink: async (dataTransfer, options) => events.push(['openDroppedLink', dataTransfer, options])
  });

  const dragEnter = createFakeDropEvent({ target: 'drop-zone' });
  controller.handleDropZoneDragEnter(dragEnter);
  assert.equal(dragEnter.defaultPrevented, true, 'Link drop controller must prevent default navigation on dragenter.');
  assert.equal(classNames.has('is-dragging'), true, 'Link drop controller must add hover styling on dragenter.');
  assert.deepEqual(events.at(-1), ['dropMessage', 'translated:dropCheckLink', 'neutral'], 'Link drop controller must show link-check copy on dragenter.');

  const dragOver = createFakeDropEvent({ dataTransfer: {} });
  controller.handleDropZoneDragOver(dragOver);
  assert.equal(dragOver.dataTransfer.dropEffect, 'copy', 'Link drop controller must set copy dropEffect on dragover.');

  hasViewerUrl = true;
  controller.handleDropZoneDragLeave(createFakeDropEvent({ relatedTarget: 'outside' }));
  assert.equal(classNames.has('is-dragging'), false, 'Link drop controller must remove hover styling after leaving the drop zone.');
  assert.deepEqual(events.at(-1), ['dropMessage', 'translated:dropReplaceCurrent', 'neutral'], 'Link drop controller must restore replace-current copy when a viewer is open.');

  await controller.handleLinkDrop(createFakeDropEvent({ dataTransfer: { text: 'https://example.test/' } }));
  assert.deepEqual(
    events.at(-1),
    ['openDroppedLink', { text: 'https://example.test/' }, { invalidStatus: 'translated:invalidLink' }],
    'Link drop controller must pass dropped data and localized invalid-status copy to the opener.'
  );

  const outsideDrop = createFakeDropEvent({ type: 'drop', target: 'outside' });
  controller.preventPageDropNavigation(outsideDrop);
  assert.equal(outsideDrop.defaultPrevented, true, 'Link drop controller must block page-level drops outside allowed targets.');
  assert.deepEqual(events.at(-1), ['dropMessage', 'translated:dropInPreviewOnly', 'neutral'], 'Link drop controller must explain rejected outside drops.');

  const railDrop = createFakeDropEvent({ type: 'drop', target: 'rail-item' });
  controller.preventPageDropNavigation(railDrop);
  assert.equal(railDrop.defaultPrevented, false, 'Link drop controller must allow Bookmark Rail drops to reach the rail controller.');

  function createFakeDropEvent(overrides = {}) {
    return {
      type: '',
      target: '',
      relatedTarget: '',
      dataTransfer: null,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...overrides
    };
  }
}

async function verifySidePanelDebounceUtility() {
  // Side Panel Debounce Regression Set (Keep delayed draft saves flushable during teardown and cancellable when pending work is discarded.)
  const calls = [];
  const clearedTimers = [];
  const callbacks = new Map();
  let nextTimer = 10;
  const timerApi = {
    setTimeout(callback, wait) {
      const timer = nextTimer++;
      callbacks.set(timer, { callback, wait });
      return timer;
    },
    clearTimeout(timer) {
      clearedTimers.push(timer);
      callbacks.delete(timer);
    }
  };
  const debounced = debounce(async (value) => {
    calls.push(value);
  }, 350, timerApi);

  debounced('first');
  debounced('second');
  assert.equal(callbacks.has(10), false, 'Debounce helper must clear the superseded timer before scheduling a newer save.');
  assert.equal(callbacks.get(11)?.wait, 350, 'Debounce helper must pass the configured wait value to the timer API.');

  await debounced.flush();
  assert.deepEqual(calls, ['second'], 'Debounce helper flush() must execute the newest pending callback exactly once.');
  assert.equal(clearedTimers.includes(11), true, 'Debounce helper flush() must clear the pending timer before immediate execution.');

  debounced('third');
  debounced.cancel();
  assert.equal(callbacks.size, 0, 'Debounce helper cancel() must remove pending timers.');
  assert.deepEqual(calls, ['second'], 'Debounce helper cancel() must not execute discarded pending work.');
}

function verifySidePanelRuntimeErrorUtilities() {
  // Side Panel Runtime Error Regression Set (Keep stale Chrome worker contexts and superseded viewer preparations classified as recoverable no-ops.)
  assert.equal(
    isStaleWorkerError(new Error('Receiving end does not exist.')),
    true,
    'Runtime error helper must classify disconnected Chrome runtime listeners as stale worker errors.'
  );
  assert.equal(
    isStaleWorkerError(new Error('Unknown message type: PING')),
    true,
    'Runtime error helper must classify outdated worker protocol handlers as stale worker errors.'
  );
  assert.equal(isStaleWorkerError(new Error('Other failure')), false, 'Runtime error helper must not hide unrelated worker errors.');

  const stalePrepare = new Error('A newer navigation superseded this request.');
  stalePrepare.name = 'StaleSidePanelPrepareError';
  assert.equal(isStalePrepareError(stalePrepare), true, 'Runtime error helper must classify named stale prepare errors.');
  assert.equal(
    isStalePrepareError(new Error('A newer navigation superseded this request.')),
    true,
    'Runtime error helper must classify stale prepare errors by message for cross-realm compatibility.'
  );
  assert.equal(isStalePrepareError(new Error('Prepare failed')), false, 'Runtime error helper must not hide unrelated prepare errors.');
}

async function verifySidePanelPermissions() {
  // Side Panel Permission Regression Set (Keep optional Chrome permission prompting behind explicit diagnostics and No-SW recovery paths.)
  assert.deepEqual(
    DIAGNOSTIC_OPTIONAL_PERMISSIONS,
    ['declarativeNetRequestFeedback', 'webRequest'],
    'Permission helper must keep diagnostic observability permissions grouped together.'
  );
  assert.deepEqual(
    SERVICE_WORKER_RECOVERY_OPTIONAL_PERMISSIONS,
    ['browsingData'],
    'Permission helper must keep browsingData isolated to No-SW recovery.'
  );

  let requested = false;
  assert.equal(
    await requestOptionalPermissions({
      contains: async () => true,
      request: async () => {
        requested = true;
        return false;
      }
    }, DIAGNOSTIC_OPTIONAL_PERMISSIONS),
    true,
    'Permission helper must return true without prompting when all permissions are already granted.'
  );
  assert.equal(requested, false, 'Permission helper must skip request() when contains() already grants the permissions.');

  const requestPayloads = [];
  assert.equal(
    await requestOptionalPermissions({
      contains: async () => false,
      request: async (payload) => {
        requestPayloads.push(payload);
        return true;
      }
    }, SERVICE_WORKER_RECOVERY_OPTIONAL_PERMISSIONS),
    true,
    'Permission helper must request missing optional permissions.'
  );
  assert.deepEqual(
    requestPayloads,
    [{ permissions: ['browsingData'] }],
    'Permission helper must pass Chrome a mutable permissions request copy.'
  );
  assert.equal(await requestOptionalPermissions(null, DIAGNOSTIC_OPTIONAL_PERMISSIONS), false, 'Permission helper must fail closed when chrome.permissions is unavailable.');
  assert.equal(
    await requestOptionalPermissions({ request: async () => { throw new Error('denied'); } }, DIAGNOSTIC_OPTIONAL_PERMISSIONS),
    false,
    'Permission helper must normalize Chrome permission API failures to false.'
  );
}

function verifySidePanelDropUrlUtilities() {
  // Side Panel Drop URL Utilities Regression Set (Keep URI-list priority, HTML href parsing, and plain-text URL extraction outside sidepanel.js.)
  assert.equal(
    extractDroppedUrl(createFakeDataTransfer({
      'text/uri-list': '# comment\nhttps://uri-list.test/path',
      'text/html': '<a href="https://html.test/">html</a>',
      'text/plain': 'https://plain.test/'
    })),
    'https://uri-list.test/path',
    'Drop URL utility must prefer the first non-comment URI list entry.'
  );
  assert.equal(
    extractHrefFromHtml('<a href="https://html.test/path">html</a>', createFakeDomParser('https://html.test/path')),
    'https://html.test/path',
    'Drop URL utility must extract anchor hrefs from dragged HTML.'
  );
  assert.equal(
    extractDroppedUrl(createFakeDataTransfer({
      'text/html': '<a href="https://html-drop.test/path">html</a>'
    }), createFakeDomParser('https://html-drop.test/path')),
    'https://html-drop.test/path',
    'Drop URL utility must fall back to HTML href when no URI list entry exists.'
  );
  assert.equal(
    extractUrlFromText('open https://plain.test/path now'),
    'https://plain.test/path',
    'Drop URL utility must extract explicit http URLs from text.'
  );
  assert.equal(
    extractUrlFromText('plain.test/path'),
    'plain.test/path',
    'Drop URL utility must preserve bare host URLs for later localized validation.'
  );

  function createFakeDataTransfer(values) {
    return {
      getData(type) {
        return values[type] || '';
      }
    };
  }

  function createFakeDomParser(href) {
    return class FakeDomParser {
      parseFromString() {
        return {
          querySelector(selector) {
            return selector === 'a[href]' ? { href } : null;
          }
        };
      }
    };
  }
}

function verifySidePanelDiagnosisFormatter() {
  // Side Panel Diagnosis Formatter Regression Set (Keep diagnostics report sections, suggestions, matched-rule summaries, and session-rule lines outside sidepanel.js.)
  const translate = (key, substitutions) => substitutions === undefined ? key : `${key}:${substitutions}`;
  const diagnosis = {
    requestedUrl: 'https://diagnose.test/start',
    finalUrl: 'https://diagnose.test/final',
    rawIframe: false,
    status: 200,
    ok: true,
    redirected: true,
    elapsedMs: 12,
    title: 'Diagnose',
    headers: { 'x-frame-options': 'DENY' },
    frameRisk: ['x-frame-options'],
    matchedRules: {
      supported: true,
      ruleIds: [101],
      matchedFrameCompatibility: false,
      matchedMobileUserAgent: true,
      debugEvents: [
        { ruleId: 101, request: { type: 'xmlhttprequest', method: 'GET', tabId: -1, frameId: 0, url: 'https://diagnose.test/probe' } }
      ]
    },
    frameRequests: [],
    sessionRules: [
      { id: 101, actionType: 'modifyHeaders', urlFilter: 'diagnose.test', resourceTypes: ['main_frame'], modifiedResponseHeaders: ['x-frame-options'] }
    ]
  };
  const report = formatDiagnosis(diagnosis, translate);

  assert.equal(
    getDiagnosisSuggestion(diagnosis, translate),
    'diagnosisOnlyProbeSuggestion',
    'Diagnosis formatter must suggest probe-only recovery when DNR frame rules did not see document requests.'
  );
  assert.equal(report.includes('diagnosisRequestedUrl: https://diagnose.test/start'), true, 'Diagnosis formatter must include requested URL.');
  assert.equal(report.includes('diagnosisRecentRules:#101'), true, 'Diagnosis formatter must include recent matched DNR rule ids.');
  assert.equal(report.includes('- #101 modifyHeaders diagnose.test [main_frame]'), true, 'Diagnosis formatter must include session rule summaries.');
  assert.equal(
    getDiagnosisSuggestion({ rawIframe: true }, translate),
    'diagnosisRawIframeSuggestion',
    'Diagnosis formatter must prefer the raw iframe suggestion when raw iframe loading succeeds.'
  );
}

async function verifySidePanelRuntimeClient() {
  // Side Panel Runtime Client Regression Set (Protect the UI-to-worker protocol boundary after context attachment and targeted routing move out of sidepanel.js.)
  const sentMessages = [];
  const client = createSidePanelRuntimeClient({
    chromeRuntime: {
      async sendMessage(message) {
        sentMessages.push(message);
        if (message.type === 'FAIL_REQUEST') {
          return { ok: false, error: 'Worker rejected request.', errorName: 'WorkerProtocolError' };
        }
        return { ok: true, echoType: message.type };
      }
    },
    panelContext: () => ({ panelInstanceId: 'panel-a', panelWindowId: 7 }),
    translate: (key) => `translated:${key}`
  });

  const success = await client.send({ type: 'PING_WORKER' });
  assert.deepEqual(
    sentMessages[0],
    { type: 'PING_WORKER', panelInstanceId: 'panel-a', panelWindowId: 7 },
    'Runtime client send() must attach the current Side Panel context to worker requests.'
  );
  assert.deepEqual(success, { ok: true, echoType: 'PING_WORKER' }, 'Runtime client send() must return successful worker responses unchanged.');

  await assert.rejects(
    () => client.send({ type: 'FAIL_REQUEST' }),
    (error) => {
      assert.equal(error.message, 'Worker rejected request.', 'Runtime client send() must surface worker error messages.');
      assert.equal(error.name, 'WorkerProtocolError', 'Runtime client send() must preserve worker error names for UI-specific handling.');
      return true;
    }
  );

  assert.deepEqual(
    client.withPanelContext({ type: 'SAVE_PANEL_STATE' }),
    { type: 'SAVE_PANEL_STATE', panelInstanceId: 'panel-a', panelWindowId: 7 },
    'Runtime client withPanelContext() must keep payload data while adding panel identity.'
  );
  assert.equal(client.isMessageForCurrentPanel({ type: 'BROADCAST_STATE' }), true, 'Runtime client must accept legacy broadcast messages.');
  assert.equal(
    client.isMessageForCurrentPanel({ type: 'TARGETED_STATE', panelInstanceId: 'panel-b' }),
    false,
    'Runtime client must reject messages targeted to another Side Panel instance.'
  );
  assert.equal(
    client.isMessageForCurrentPanel({ type: 'TARGETED_STATE', panelWindowId: 9 }),
    false,
    'Runtime client must reject window-targeted messages from another browser window when no panel instance is present.'
  );
}

async function verifySidePanelSettingsMenuController() {
  // Side Panel Settings Menu Controller Regression Set (Keep viewer command disabling, submenu switching, Escape close behavior, and roving keyboard focus outside sidepanel.js.)
  let activeElement = null;
  const focusEvents = [];
  const closeBookmarkEvents = [];
  const localeStateEvents = [];
  const dismissLayerEvents = [];
  const translatedKeys = [];
  const currentState = { viewerUrl: '', viewerUaMode: 'mobile' };
  const rootButtons = [
    createFakeMenuButton('reload'),
    createFakeMenuButton('toggleUa'),
    createFakeMenuButton('diagnose'),
    createFakeMenuButton('open-main')
  ];
  const localeButtons = [
    createFakeMenuButton('locale-default'),
    createFakeMenuButton('locale-zh')
  ];
  const elements = {
    settingsMenu: createFakeMenuElement('settings', []),
    settingsRootMenu: createFakeMenuElement('root', rootButtons),
    localeMenu: createFakeMenuElement('locale', localeButtons),
    bookmarkRailSettingsButton: createFakeMenuButton('gear'),
    reloadMenuItem: rootButtons[0],
    toggleUaMenuItem: rootButtons[1],
    diagnoseMenuItem: rootButtons[2],
    openMainWindowMenuItem: rootButtons[3],
    languageMenuItem: createFakeMenuButton('language'),
    railHomeButton: createFakeMenuButton('home')
  };
  elements.settingsMenu.hidden = true;
  elements.localeMenu.hidden = true;

  const controller = createSidePanelSettingsMenuController({
    elements,
    state: () => currentState,
    translate: (key) => {
      translatedKeys.push(key);
      return `translated:${key}`;
    },
    closeBookmarkMenu: () => closeBookmarkEvents.push('close'),
    updateLocaleMenuState: () => localeStateEvents.push('update'),
    syncViewerMenuDismissLayer: () => dismissLayerEvents.push('sync'),
    requestAnimationFrameImpl: (callback) => callback(),
    activeElement: () => activeElement
  });

  controller.updateState();
  assert.equal(elements.reloadMenuItem.disabled, true, 'Settings controller must disable reload with no active viewer URL.');
  assert.equal(elements.diagnoseMenuItem.disabled, true, 'Settings controller must disable diagnostics with no active viewer URL.');
  assert.equal(elements.openMainWindowMenuItem.disabled, true, 'Settings controller must disable Open in main window with no active viewer URL.');
  assert.equal(elements.toggleUaMenuItem.textContent, 'translated:toggleUaDesktop', 'Settings controller must label mobile mode as switching to desktop UA.');

  currentState.viewerUrl = 'https://example.test/';
  currentState.viewerUaMode = 'desktop';
  controller.open();
  assert.equal(elements.settingsMenu.hidden, false, 'Settings controller open() must reveal the menu.');
  assert.equal(elements.bookmarkRailSettingsButton.classList.contains('is-open'), true, 'Settings controller open() must mark the rail gear as open.');
  assert.equal(elements.bookmarkRailSettingsButton.attributes['aria-expanded'], 'true', 'Settings controller open() must update expanded ARIA state.');
  assert.equal(elements.reloadMenuItem.disabled, false, 'Settings controller must enable reload with an active viewer URL.');
  assert.equal(elements.openMainWindowMenuItem.disabled, false, 'Settings controller must enable Open in main window with an active viewer URL.');
  assert.equal(elements.toggleUaMenuItem.textContent, 'translated:toggleUaMobile', 'Settings controller must label desktop mode as switching to mobile UA.');
  assert.deepEqual(closeBookmarkEvents, ['close'], 'Settings controller open() must close the bookmark menu first.');
  assert.equal(focusEvents.at(-1), 'reload', 'Settings controller open() must focus the first enabled root menu item.');

  controller.openLanguageSubmenu(createFakeKeyboardEvent('click'));
  assert.equal(elements.settingsRootMenu.hidden, true, 'Settings controller must hide root commands when the language submenu opens.');
  assert.equal(elements.localeMenu.hidden, false, 'Settings controller must show locale choices when the language submenu opens.');
  assert.equal(elements.languageMenuItem.attributes['aria-expanded'], 'true', 'Settings controller must expose language submenu expanded state.');
  assert.deepEqual(localeStateEvents, ['update'], 'Settings controller must refresh locale checked state before showing the submenu.');
  assert.equal(focusEvents.at(-1), 'locale-default', 'Settings controller must focus the first locale item in the submenu.');

  activeElement = localeButtons[0];
  controller.handleKeyDown(createFakeKeyboardEvent('ArrowDown'));
  assert.equal(focusEvents.at(-1), 'locale-zh', 'Settings controller ArrowDown must move focus within the visible submenu.');

  controller.handleKeyDown(createFakeKeyboardEvent('Escape'));
  assert.equal(elements.settingsMenu.hidden, true, 'Settings controller Escape must close the menu.');
  assert.equal(elements.bookmarkRailSettingsButton.attributes['aria-expanded'], 'false', 'Settings controller Escape must clear expanded ARIA state.');
  assert.equal(focusEvents.at(-1), 'gear', 'Settings controller Escape must restore focus to the rail gear.');

  let actionRan = false;
  controller.open();
  await controller.runAction(() => {
    actionRan = true;
  });
  assert.equal(actionRan, true, 'Settings controller runAction() must execute the delegated command.');
  assert.equal(elements.settingsMenu.hidden, true, 'Settings controller runAction() must close the menu before command completion.');
  assert.equal(dismissLayerEvents.length >= 1, true, 'Settings controller must resync the viewer dismiss layer during menu visibility changes.');

  function createFakeMenuButton(id) {
    return {
      id,
      hidden: false,
      disabled: false,
      textContent: '',
      attributes: {},
      classList: createFakeClassList(),
      focus() {
        activeElement = this;
        focusEvents.push(id);
      },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }
    };
  }

  function createFakeMenuElement(id, buttons) {
    return {
      id,
      hidden: false,
      attributes: {},
      classList: createFakeClassList(),
      querySelectorAll(selector) {
        return selector === 'button[role^="menuitem"]' ? buttons : [];
      },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }
    };
  }

  function createFakeClassList() {
    const values = new Set();
    return {
      add(value) {
        values.add(value);
      },
      remove(value) {
        values.delete(value);
      },
      contains(value) {
        return values.has(value);
      }
    };
  }

  function createFakeKeyboardEvent(key) {
    return {
      key,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      }
    };
  }
}

async function verifySidePanelViewerController() {
  // Side Panel Viewer Controller Regression Set (Keep iframe open, external handoff, load timer, close cleanup, and UA projection stable outside sidepanel.js.)
  const state = {
    viewerNavigationToken: '',
    viewerUrl: '',
    viewerUaMode: 'mobile',
    viewerLoadTimer: 0
  };
  const events = [];
  const messages = [];
  const persistedPageStates = [];
  const bodyClasses = new Set();
  let policyRefreshes = 0;
  let recoveryPermissionRequests = 0;
  const elements = createFakeViewerElements();
  const controller = createSidePanelViewerController({
    state,
    elements,
    bodyClassList: {
      add: (name) => bodyClasses.add(name),
      remove: (name) => bodyClasses.delete(name)
    },
    timerApi: {
      clearTimeout: (timer) => events.push(['clearTimeout', timer]),
      setTimeout: (_callback, wait) => {
        events.push(['setTimeout', wait]);
        return 42;
      }
    },
    cryptoApi: { randomUUID: () => 'navigation-token-a' },
    translate: (key) => `translated:${key}`,
    validateWebUrl: (value) => String(value).startsWith('https://')
      ? { ok: true, url: String(value), reason: '' }
      : { ok: false, url: '', reason: 'bad-url' },
    async sendRuntimeMessage(payload) {
      messages.push(payload);
      if (payload.type === 'PREPARE_SIDE_PANEL_FRAME') {
        return {
          url: `${payload.url}?prepared=1`,
          navigationToken: payload.navigationToken,
          rawIframe: false
        };
      }
      return { ok: true };
    },
    setViewerStatus: (text) => events.push(['viewerStatus', text]),
    setDropMessage: (text, tone = 'neutral') => events.push(['dropMessage', text, tone]),
    setSyncStatus: (text) => events.push(['syncStatus', text]),
    syncViewerMenuDismissLayer: () => events.push(['syncDismissLayer']),
    updateSettingsMenuState: () => events.push(['settingsState']),
    renderBookmarks: () => events.push(['renderBookmarks']),
    refreshNavigationPolicy: async () => {
      policyRefreshes += 1;
    },
    shouldOpenOutsideSidePanel: () => false,
    hasServiceWorkerBypassPolicy: () => true,
    getExternalOpenMode: () => 'sidePanel',
    requireServiceWorkerRecoveryPermissions: async () => {
      recoveryPermissionRequests += 1;
    },
    persistPageState: async (overrides) => {
      persistedPageStates.push(overrides);
    },
    windowClose: () => events.push(['windowClose'])
  });

  await controller.openUrlInSidePanel('https://example.test/page');
  assert.equal(policyRefreshes, 1, 'Viewer controller must refresh Bookmark navigation policy before a normal open.');
  assert.equal(recoveryPermissionRequests, 1, 'Viewer controller must request No-SW recovery permission when the current policy requires it.');
  assert.deepEqual(
    messages[0],
    {
      type: 'PREPARE_SIDE_PANEL_FRAME',
      url: 'https://example.test/page',
      preserveServiceWorkerBlock: true,
      uaMode: 'mobile',
      navigationToken: 'navigation-token-a'
    },
    'Viewer controller must prepare iframe loads through the worker with token, UA mode, and No-SW intent.'
  );
  assert.equal(state.viewerUrl, 'https://example.test/page?prepared=1', 'Viewer controller must commit the prepared frame URL to state.');
  assert.equal(elements.linkFrame.src, 'https://example.test/page?prepared=1', 'Viewer controller must set the iframe src to the prepared frame URL.');
  assert.equal(elements.viewerFrameWrap.hidden, false, 'Viewer controller must reveal the iframe wrapper after preparation.');
  assert.equal(bodyClasses.has('viewer-active'), true, 'Viewer controller must mark the document body as viewer-active.');
  assert.deepEqual(persistedPageStates[0], { viewerUrl: 'https://example.test/page?prepared=1' }, 'Viewer controller must persist successful viewer opens.');
  assert.equal(events.some((event) => event[0] === 'setTimeout' && event[1] === 5000), true, 'Viewer controller must arm the long-load warning timer.');

  controller.handleViewerLoad();
  assert.equal(events.some((event) => event[0] === 'viewerStatus' && event[1] === 'translated:loadComplete'), true, 'Viewer controller must report iframe load completion.');
  assert.equal(events.some((event) => event[0] === 'clearTimeout' && event[1] === 42), true, 'Viewer controller must clear the active load timer after iframe load.');

  const policyRefreshesAfterLoad = policyRefreshes;
  await controller.handleEmbeddedFrameLocationChange('https://example.test/page?prepared=1#section');
  assert.equal(policyRefreshes, policyRefreshesAfterLoad, 'Viewer controller must not re-run Bookmark policy for hash-only iframe location sync.');
  assert.equal(state.viewerUrl, 'https://example.test/page?prepared=1#section', 'Viewer controller must keep the iframe-reported full URL, including hash routes.');
  assert.equal(elements.viewerUrl.title, 'https://example.test/page?prepared=1#section', 'Viewer controller must display the iframe-reported full URL.');
  assert.deepEqual(persistedPageStates.at(-1), { viewerUrl: 'https://example.test/page?prepared=1#section' }, 'Viewer controller must persist hash-only iframe location updates.');

  await controller.openViewerInTab();
  assert.deepEqual(
    messages.find((message) => message.type === 'OPEN_WEB_URL'),
    { type: 'OPEN_WEB_URL', url: 'https://example.test/page?prepared=1#section' },
    'Viewer controller must open the iframe current full URL in the main window.'
  );

  await controller.closeViewer();
  assert.equal(state.viewerUrl, '', 'Viewer controller close() must clear the active viewer URL.');
  assert.equal(elements.linkFrame.removedAttributes.includes('src'), true, 'Viewer controller close() must remove the iframe src attribute.');
  assert.equal(elements.viewerFrameWrap.hidden, true, 'Viewer controller close() must hide the iframe wrapper.');
  assert.equal(bodyClasses.has('viewer-active'), false, 'Viewer controller close() must remove the viewer-active body class.');
  assert.deepEqual(persistedPageStates.at(-1), { viewerUrl: '' }, 'Viewer controller close() must persist an empty viewer URL.');

  const externalMessages = [];
  const externalState = {
    viewerNavigationToken: '',
    viewerUrl: '',
    viewerUaMode: 'mobile',
    viewerLoadTimer: 0
  };
  const externalController = createSidePanelViewerController({
    state: externalState,
    elements: createFakeViewerElements(),
    bodyClassList: { add() {}, remove() {} },
    timerApi: { clearTimeout() {}, setTimeout: () => 1 },
    cryptoApi: { randomUUID: () => 'navigation-token-b' },
    translate: (key) => `translated:${key}`,
    validateWebUrl: (value) => ({ ok: true, url: String(value), reason: '' }),
    async sendRuntimeMessage(payload) {
      externalMessages.push(payload);
      return {};
    },
    setViewerStatus() {},
    setDropMessage() {},
    setSyncStatus() {},
    syncViewerMenuDismissLayer() {},
    updateSettingsMenuState() {},
    renderBookmarks() {},
    refreshNavigationPolicy: async () => {},
    shouldOpenOutsideSidePanel: () => true,
    hasServiceWorkerBypassPolicy: () => false,
    getExternalOpenMode: () => 'openInSideWindow',
    requireServiceWorkerRecoveryPermissions: async () => {},
    persistPageState: async () => {},
    windowClose() {}
  });

  await externalController.openUrlInSidePanel('https://mail.example.test/');
  assert.deepEqual(
    externalMessages[0],
    { type: 'OPEN_WEB_URL_IN_SIDE_WINDOW', url: 'https://mail.example.test/' },
    'Viewer controller must hand openInSideWindow policies to the side-window worker command.'
  );

  function createFakeViewerElements() {
    return {
      linkFrame: {
        src: '',
        removedAttributes: [],
        removeAttribute(name) {
          this.removedAttributes.push(name);
          if (name === 'src') this.src = '';
        }
      },
      viewerFrameWrap: { hidden: true },
      viewerModeLabel: { textContent: '', title: '' },
      viewerUrl: { textContent: '', title: '' }
    };
  }
}

function verifySidePanelNavigationPolicyAdapter() {
  // Side Panel Navigation Policy Adapter Regression Set (Keep Bookmark-derived launch policy and current-viewer reapply decisions stable outside sidepanel.js.)
  let viewerUrl = 'https://mail.google.com/inbox#primary';
  const bookmarks = [
    { id: 'mail', url: 'https://mail.google.com/', openMode: 'openInSideWindow' },
    { id: 'docs', url: 'https://docs.example.test/', openMode: 'noSwReload' },
    { id: 'plain', url: 'https://plain.example.test/', openMode: 'sidePanel' }
  ];
  const adapter = createSidePanelNavigationPolicyAdapter({
    getBookmarks: () => bookmarks,
    getViewerUrl: () => viewerUrl
  });

  assert.equal(
    adapter.getExternalOpenMode('https://mail.google.com/thread/1'),
    'openInSideWindow',
    'Navigation policy adapter must expose Side Window mode from current Bookmark state.'
  );
  assert.equal(
    adapter.shouldOpenOutsideSidePanel('https://mail.google.com/thread/1'),
    true,
    'Navigation policy adapter must send external Bookmark modes outside the Side Panel Viewer.'
  );
  assert.equal(
    adapter.hasServiceWorkerBypassPolicy('https://docs.example.test/page'),
    true,
    'Navigation policy adapter must expose No-SW reload decisions from current Bookmark state.'
  );
  assert.equal(
    adapter.getPolicySignature('https://plain.example.test/page'),
    'sidePanel',
    'Navigation policy adapter must report the effective sidePanel policy signature for default-mode Bookmarks.'
  );
  assert.equal(
    adapter.doesBookmarkMatchUrl({ url: 'https://unrelated.example/' }, 'https://mail.google.com/inbox'),
    false,
    'Navigation policy adapter must avoid broad substring matches between unrelated hosts.'
  );
  assert.equal(
    adapter.doesBookmarkMatchUrl({ url: 'https://evilmail.google.example/' }, 'https://mail.google.com/inbox'),
    false,
    'Navigation policy adapter must not treat parent-looking labels as matching when host coverage fails.'
  );
  assert.equal(
    adapter.doesBookmarkMatchUrl({ url: 'https://unrelated.example/' }, 'https://docs.example.test/page'),
    false,
    'Navigation policy adapter must keep unrelated local Bookmark edits from reloading the current viewer.'
  );
  assert.equal(
    adapter.shouldReapplyForCurrentViewer({ affectedRecord: { url: 'https://unrelated.example/' } }),
    false,
    'Navigation policy adapter must not reapply the current viewer for unaffected Bookmark edits.'
  );
  assert.equal(
    adapter.shouldReapplyForCurrentViewer({ affectedRecord: { url: 'https://mail.google.com/' } }),
    true,
    'Navigation policy adapter must reapply when the changed Bookmark covers the current viewer URL.'
  );
  assert.equal(
    adapter.shouldReapplyForCurrentViewer({ previousPolicySignature: 'openInSideWindow' }),
    false,
    'Navigation policy adapter must skip cross-panel reapply when the effective openMode did not change.'
  );
  assert.equal(
    adapter.shouldReapplyForCurrentViewer({ previousPolicySignature: 'sidePanel' }),
    true,
    'Navigation policy adapter must reapply when a cross-panel Bookmark refresh changes the effective openMode.'
  );

  viewerUrl = '';
  assert.equal(
    adapter.shouldReapplyForCurrentViewer(),
    false,
    'Navigation policy adapter must not reapply when there is no active viewer URL.'
  );
}

function verifySidePanelRuleLeaseRegistry() {
  // Side Panel Rule Lease Registry Regression Set (Exercise per-panel lease reuse, independent window leases, release behavior, and dynamic rule classification outside the worker adapter.)
  const registry = createSidePanelRuleLeaseRegistry();
  const parsedUrl = new URL('https://example.com/path');
  const otherUrl = new URL('https://example.org/path');
  const panelLease = registry.getLease(parsedUrl, { panelInstanceId: 'panel-a', panelWindowId: 1 });
  const reusedPanelLease = registry.getLease(otherUrl, { panelInstanceId: 'panel-a', panelWindowId: 1 });
  const windowLease = registry.getLease(parsedUrl, { panelWindowId: 2 });

  assert.equal(panelLease, reusedPanelLease, 'Panel leases must be reused by panel instance key.');
  assert.notEqual(panelLease, windowLease, 'Different windows must receive independent leases.');
  assert.deepEqual(panelLease.ruleIds, [SIDE_PANEL_SITE_RULE_ID_BASE, SIDE_PANEL_SITE_RULE_ID_BASE + 1], 'First lease must start at the reserved dynamic rule id base.');
  assert.equal(registry.getLeaseKey(parsedUrl, { panelInstanceId: 'panel-a' }), 'panel:panel-a', 'Panel lease key must prefer panel instance id.');
  assert.equal(registry.getLeaseKey(parsedUrl, { panelWindowId: 2 }), 'window:2', 'Window lease key must be used when no panel instance id exists.');
  assert.equal(registry.getLeaseKey(parsedUrl, {}), 'origin:https://example.com', 'Origin lease key must remain the fallback.');
  assert.equal(registry.getLeaseKeyFromContext({ windowId: 2 }), 'window:2', 'Window cleanup context must resolve release keys without a URL.');
  assert.equal(registry.isLeasedFrameOriginFallbackRuleId(panelLease.frameOriginFallbackRuleId), true, 'Frame fallback lease id must be classified.');
  assert.equal(registry.isLeasedServiceWorkerBlockRuleId(panelLease.serviceWorkerBlockRuleId), true, 'No-SW lease id must be classified.');

  const releasedLease = registry.releaseLeaseByKey('panel:panel-a');
  assert.equal(releasedLease, panelLease, 'Release must return the removed lease for Chrome DNR cleanup.');
  assert.equal(registry.isLeasedFrameOriginFallbackRuleId(panelLease.frameOriginFallbackRuleId), false, 'Released frame fallback id must stop matching diagnostics.');
  assert.equal(registry.releaseLeaseByKey('panel:panel-a'), null, 'Releasing an absent lease must be a no-op.');
}

function verifyFaviconUtilities() {
  // Redirected Favicon Regression Set (Cover HTML entity decoding, unquoted attributes, fallback ordering, and CDN-style binary MIME responses without relying on live network redirects.)
  const html = `
    <link rel="preload" href="/ignored.ico">
    <link rel='shortcut icon' href='/favicon.ico?target=https%3A%2F%2Fcdn.example.test%2Ficon.ico&amp;size=32'>
    <link rel=apple-touch-icon href=https://assets.example.test/touch.png>
  `;
  const candidates = extractFaviconCandidates(html, 'https://example.test/path/page.html');

  assert.deepEqual(
    candidates,
    [
      'https://example.test/favicon.ico?target=https%3A%2F%2Fcdn.example.test%2Ficon.ico&size=32',
      'https://assets.example.test/touch.png',
      'https://example.test/favicon.ico'
    ],
    'Favicon candidates must decode HTML entities, support unquoted attributes, and keep /favicon.ico as fallback.'
  );
  assert.equal(
    resolveFaviconUrl(html, 'https://example.test/path/page.html'),
    candidates[0],
    'Static favicon resolution must return the first valid candidate.'
  );
  assert.equal(
    isSupportedFaviconResponse('application/octet-stream', 'https://cdn.example.test/icons/favicon.ico?cache=1'),
    true,
    'Redirected favicon responses may use octet-stream when the final URL has an image extension.'
  );
  assert.equal(
    isSupportedFaviconResponse('application/octet-stream', 'https://cdn.example.test/icons/download'),
    false,
    'Generic binary responses without an icon-like final URL must not be cached as favicons.'
  );
  assert.equal(
    isSupportedFaviconResponse('text/html', 'https://cdn.example.test/icons/favicon.ico'),
    false,
    'HTML redirect/error pages must not be cached as favicons even when the URL looks icon-like.'
  );
}

function verifyServiceWorkerDnrInstallPath() {
  // Service Worker DNR Install Guard (Use a narrow source-level assertion until the worker's Chrome API lifecycle is extracted into a pure module.) This catches regressions back to removing every Side Panel rule id from the global session.
  const source = readFileSync(join(root, 'src/entry/service-worker.ts'), 'utf8');

  assert.equal(
    /removeRuleIds:\s*SIDE_PANEL_RULE_IDS/.test(source),
    false,
    'service-worker.js must not remove the full Side Panel rule set during panel install.'
  );
  assert.equal(
    /removeRuleIds:\s*ruleIds/.test(source),
    false,
    'service-worker.js must not use an opaque full-rule replacement variable for Side Panel install.'
  );
  assert.equal(
    source.includes('buildSidePanelRuleUpdatePlan(lease.ruleIds, sharedRules, siteRules)'),
    true,
    'service-worker.js must build scoped Side Panel DNR update plans from the current lease.'
  );
  assert.equal(
    source.includes('sidePanelRuleLeaseRegistry.isLeasedFrameOriginFallbackRuleId(ruleId)'),
    true,
    'service-worker.js must delegate leased frame fallback classification to the Side Panel rule lease registry.'
  );
  assert.equal(
    source.includes('sidePanelRuleLeaseRegistry.getLease(parsedUrl, options)'),
    true,
    'service-worker.js must allocate Side Panel site-rule leases through the registry.'
  );
}

function verifySidePanelStartupResilience() {
  // Side Panel Startup Resilience Guard (Keep Chrome window-resolution failures from blocking persisted UI state, default Bookmarks, and capture rendering.)
  const sidePanelSource = readText('src/entry/sidepanel.ts');
  const workerSource = readText('src/entry/service-worker.ts');
  const startupMigrationSource = readText('src/sidepanel/sidepanel-startup-migrations.ts');

  assert.equal(
    sidePanelSource.includes('Side Panel registration failed; continuing without window-scoped routing'),
    true,
    'sidepanel.js must keep registration failure from aborting Side Panel startup.'
  );
  assert.equal(
    sidePanelSource.includes('Active tab sync failed during startup'),
    true,
    'sidepanel.js must keep active-tab resolution failure from aborting persisted UI rendering.'
  );
  assert.equal(
    workerSource.includes('if (!panelInstanceId)'),
    true,
    'service-worker.js must require only the panel instance id for Side Panel registration.'
  );
  assert.equal(
    workerSource.includes('!panelInstanceId || !Number.isInteger(windowId)'),
    false,
    'service-worker.js must not reject Side Panel registration only because Chrome could not resolve a concrete window id.'
  );
  assert.equal(
    workerSource.includes('windowId: Number.isInteger(windowId) ? windowId : null'),
    true,
    'service-worker.js must preserve panel registrations with a null window id fallback.'
  );
  assert.equal(
    startupMigrationSource.includes('await seedInitialBookmarks({ publishChange, iconCache, loadPackagedBookmarkIconBlob })'),
    true,
    'Startup migrations must apply default Bookmark icon seeding only inside the first-run seed path.'
  );
  assert.equal(
    startupMigrationSource.includes('migrateInitialBookmarkPresetIcons'),
    false,
    'Startup migrations must not reapply default Bookmark icon rules after Bookmark ownership transfers to the user.'
  );
  assert.equal(
    sidePanelSource.includes('loadPackagedBookmarkIconBlob,'),
    true,
    'Side Panel startup must inject a packaged icon loader for direct IndexedDB preset icon seeding.'
  );
}
