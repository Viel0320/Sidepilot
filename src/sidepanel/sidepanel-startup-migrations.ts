import {
  NAVIGATION_POLICY_MODE_NO_SW_RELOAD,
  NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW,
  NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW,
  NAVIGATION_POLICY_RULE_MODES,
  getNormalizedHostname,
  normalizeBookmarkOpenMode
} from '../domain/navigation-policy.ts';
import {
  areBookmarksEmpty,
  areNotesEmpty,
  clearLegacySiteRuleRecords,
  getLegacyLocalStorageDefaults,
  hasPageState,
  loadCaptureRecords,
  loadLegacySiteRuleRecords,
  markDefaultSiteRulesSeeded,
  markInitialBookmarksSeeded,
  markLegacyCapturesMigrated,
  markLegacyLocalStorageMigrated,
  markSiteRulesIntoBookmarksMigrated,
  removeLegacyLocalStoragePayload,
  saveBookmarkRecords,
  saveCaptureRecords,
  saveNoteRecords,
  shouldRunLegacyCaptureMigration,
  shouldRunLegacyLocalStorageMigration,
  shouldRunSiteRulesIntoBookmarksMigration,
  shouldSeedDefaultSiteRules,
  shouldSeedInitialBookmarks
} from '../infrastructure/app-state-repository.ts';
import { APP_STATE_BOOKMARKS_CHANGED, APP_STATE_CAPTURES_CHANGED, APP_STATE_ICONS_CHANGED } from './sidepanel-app-state-sync.ts';
import { getBookmarkIconCacheKey } from './sidepanel-bookmark-icon-cache.ts';
import {
  buildDefaultInitialBookmarkRecords,
  buildNoteRecord,
  getDefaultInitialBookmarkPresetIconName,
  normalizeBookmarkRecord,
  normalizeCaptureRecord
} from './sidepanel-persisted-state.ts';
import { buildFallbackFaviconUrl } from './sidepanel-text-utils.ts';

type ChromeStorageLocalLike = {
  get(defaults: Record<string, unknown>): Promise<Record<string, any>>;
};

type StartupMigrationOptions = {
  chromeStorageLocal: ChromeStorageLocalLike;
  legacyCaptures: unknown;
  publishChange: (type: string) => void;
  persistBookmarks: (bookmarks: Array<Record<string, any>>) => Promise<void>;
  persistPageState: (overrides: Record<string, unknown>) => Promise<void>;
  loadPersistedBookmarks: () => Promise<Array<Record<string, any>>>;
  buildBookmark: (input: { url: string; openMode: string }) => Promise<Record<string, any>>;
  loadPackagedBookmarkIconBlob: (iconName: string) => Promise<Blob | null>;
  iconCache: {
    hasRecord: (key: string) => Promise<boolean>;
    writeRecordWithOptions: (key: string, blob: Blob, sourceUrl: string, options?: { broadcast?: boolean }) => Promise<void>;
    dataUrlToBlob: (dataUrl: string) => Blob | null;
    isSupportedBookmarkIconBlob: (blob: Blob | null | undefined) => boolean;
    isSupportedLegacyBookmarkIconBlob: (blob: Blob | null | undefined) => boolean;
  };
};

type LegacySiteRule = {
  id: string;
  domain: string;
  mode: string;
  createdAt: string;
  updatedAt: string;
};

const SITE_BLACKLIST_MODE_NO_SW_RELOAD = NAVIGATION_POLICY_MODE_NO_SW_RELOAD;
const SITE_BLACKLIST_MODE_OPEN_IN_MAIN_WINDOW = NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW;
const SITE_BLACKLIST_MODE_OPEN_IN_SIDE_WINDOW = NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW;
const SITE_BLACKLIST_MODES = NAVIGATION_POLICY_RULE_MODES;

// Default Site Rule Migration Seed (Carry the former built-in main-window domains through the one-time siteblacklist-to-Bookmark migration path.)
const DEFAULT_SITE_BLACKLIST_RECORDS = [
  { domain: 'gmail.com', mode: SITE_BLACKLIST_MODE_OPEN_IN_SIDE_WINDOW },
  { domain: 'mail.google.com', mode: SITE_BLACKLIST_MODE_OPEN_IN_SIDE_WINDOW },
  { domain: 'keep.google.com', mode: SITE_BLACKLIST_MODE_OPEN_IN_SIDE_WINDOW }
];

export async function runSidePanelStartupMigrations({
  chromeStorageLocal,
  legacyCaptures,
  publishChange,
  persistBookmarks,
  persistPageState,
  loadPersistedBookmarks,
  buildBookmark,
  loadPackagedBookmarkIconBlob,
  iconCache
}: StartupMigrationOptions): Promise<void> {
  // Startup Migration Orchestration (Run every one-time legacy data migration before the Side Panel loads persisted app state into UI memory.)
  const legacyData = await loadLegacyLocalStorageForMigration(chromeStorageLocal);
  await migrateLegacyLocalStorage(legacyData, { publishChange, persistPageState, iconCache });
  await migrateLegacyCaptures(legacyCaptures, publishChange);
  await seedInitialBookmarks({ publishChange, iconCache, loadPackagedBookmarkIconBlob });
  await migrateSiteRulesIntoBookmarks({ persistBookmarks, loadPersistedBookmarks, buildBookmark });
}

async function loadLegacyLocalStorageForMigration(chromeStorageLocal: ChromeStorageLocalLike): Promise<Record<string, any>> {
  if (!await shouldRunLegacyLocalStorageMigration()) {
    return getLegacyLocalStorageDefaults();
  }

  // Legacy Local Storage Read (Read large old chrome.storage.local payloads only before the migration marker exists to avoid startup quota pressure later.)
  return await chromeStorageLocal.get(getLegacyLocalStorageDefaults());
}

async function migrateLegacyLocalStorage(
  data: Record<string, any>,
  {
    publishChange,
    persistPageState,
    iconCache
  }: Pick<StartupMigrationOptions, 'publishChange' | 'persistPageState' | 'iconCache'>
): Promise<void> {
  if (!await shouldRunLegacyLocalStorageMigration()) return;

  const legacyBookmarks = Array.isArray(data.bookmarks) ? data.bookmarks : [];
  if (await areBookmarksEmpty() && legacyBookmarks.length) {
    // Legacy Bookmark Migration (Preserve rail order through explicit sortIndex records instead of relying on IndexedDB key order.)
    await saveBookmarkRecords(legacyBookmarks.map((bookmark, index) => normalizeBookmarkRecord(bookmark, index)));
  }

  const legacyNotes = data.notesByUrl && typeof data.notesByUrl === 'object' ? data.notesByUrl : {};
  if (await areNotesEmpty() && Object.keys(legacyNotes).length) {
    // Legacy Note Migration (Convert old URL-to-draft maps into keyed note records so future saves can update records independently.)
    await saveNoteRecords(Object.entries(legacyNotes).map(([key, value]) => buildNoteRecord(key, value as string)));
  }

  if (!await hasPageState()) {
    await persistPageState({
      viewerUrl: data.viewerUrl || '',
      viewerUaMode: data.viewerUaMode === 'desktop' ? 'desktop' : 'mobile'
    });
  }

  await migrateLegacyBookmarkIconCache(data.bookmarkIconCache || {}, iconCache, publishChange);

  // Legacy Storage Reclaim (Drop old large chrome.storage.local payloads before writing the marker so failed cleanup retries on the next startup.)
  await removeLegacyLocalStoragePayload();
  await markLegacyLocalStorageMigrated();
}

async function migrateLegacyCaptures(legacyValue: unknown, publishChange: (type: string) => void): Promise<void> {
  // Legacy Capture Migration (Copy old chrome.storage.local captures into IndexedDB once while leaving the old payload in place for downgrade safety.)
  if (!await shouldRunLegacyCaptureMigration()) return;

  const legacyCaptures = Array.isArray(legacyValue) ? legacyValue : [];
  const persistedCaptures = await loadCaptureRecords();

  if (legacyCaptures.length && !persistedCaptures.length) {
    await saveCaptureRecords(legacyCaptures.map(normalizeCaptureRecord));
    publishChange(APP_STATE_CAPTURES_CHANGED);
  }

  await markLegacyCapturesMigrated();
}

async function seedInitialBookmarks({
  publishChange,
  iconCache,
  loadPackagedBookmarkIconBlob
}: Pick<StartupMigrationOptions, 'publishChange' | 'iconCache' | 'loadPackagedBookmarkIconBlob'>): Promise<void> {
  // Initial Bookmark Seed (Install the curated first-run rail only once and only when no user or migrated Bookmarks already exist.)
  if (!await shouldSeedInitialBookmarks()) return;

  if (await areBookmarksEmpty()) {
    const initialBookmarks = buildDefaultInitialBookmarkRecords();
    await saveBookmarkRecords(initialBookmarks);
    publishChange(APP_STATE_BOOKMARKS_CHANGED);
    await writeDefaultInitialBookmarkIconCacheRecords(initialBookmarks, { iconCache, loadPackagedBookmarkIconBlob, publishChange });
  }

  await markInitialBookmarksSeeded();
}

export async function writeDefaultInitialBookmarkIconCacheRecords(
  bookmarks: Array<Record<string, any>>,
  {
    iconCache,
    loadPackagedBookmarkIconBlob,
    publishChange
  }: Pick<StartupMigrationOptions, 'iconCache' | 'loadPackagedBookmarkIconBlob' | 'publishChange'>
): Promise<{ candidateCount: number; writtenCount: number; failedCount: number }> {
  // Default Initial Bookmark Icon Cache Seed (Write name-matched packaged icon blobs directly into IndexedDB so first-run icons bypass remote favicon fetching.)
  let candidateCount = 0;
  let writtenCount = 0;
  let failedCount = 0;

  for (const bookmark of bookmarks) {
    const key = getBookmarkIconCacheKey(bookmark);
    const presetIconName = getDefaultInitialBookmarkPresetIconName(bookmark);
    if (!key || !presetIconName) continue;

    candidateCount += 1;
    if (await iconCache.hasRecord(key)) continue;

    const blob = await loadPackagedBookmarkIconBlob(presetIconName);
    if (!iconCache.isSupportedBookmarkIconBlob(blob) || !blob) {
      failedCount += 1;
      continue;
    }

    await iconCache.writeRecordWithOptions(key, blob, '', { broadcast: false });
    writtenCount += 1;
  }

  if (writtenCount > 0) {
    publishChange(APP_STATE_ICONS_CHANGED);
  }

  return { candidateCount, writtenCount, failedCount };
}

async function migrateSiteRulesIntoBookmarks({
  persistBookmarks,
  loadPersistedBookmarks,
  buildBookmark
}: Pick<StartupMigrationOptions, 'persistBookmarks' | 'loadPersistedBookmarks' | 'buildBookmark'>): Promise<void> {
  if (!await shouldRunSiteRulesIntoBookmarksMigration()) return;

  // Site Rule Projection (Move dormant siteblacklist rules into Bookmark openMode so Navigation Policy has one source of truth.)
  const existingRules = await loadSiteBlacklistRecords();
  const shouldMarkDefaultSeeded = !existingRules.length && await shouldSeedDefaultSiteRules();
  const rulesToApply = existingRules.length
    ? existingRules
    : getDefaultRulesForFreshInstall(shouldMarkDefaultSeeded);

  if (rulesToApply.length) {
    const bookmarks = await loadPersistedBookmarks();
    const nextBookmarks = await applySiteRulesToBookmarkList(bookmarks, rulesToApply, buildBookmark);
    await persistBookmarks(nextBookmarks);
    await clearLegacySiteRuleRecords();
    if (shouldMarkDefaultSeeded) {
      await markDefaultSiteRulesSeeded();
    }
  }

  await markSiteRulesIntoBookmarksMigrated();
}

async function loadSiteBlacklistRecords(): Promise<LegacySiteRule[]> {
  const records = await loadLegacySiteRuleRecords();
  return records
    .map(normalizeSiteBlacklistRecord)
    .filter(isLegacySiteRule)
    .sort(compareSiteBlacklistRecords);
}

function getDefaultRulesForFreshInstall(shouldSeed: boolean): LegacySiteRule[] {
  // Fresh Install Default Rules (Only seed the former built-in rules when this profile never seeded them before.)
  if (!shouldSeed) return [];
  return DEFAULT_SITE_BLACKLIST_RECORDS.map(normalizeSiteBlacklistRecord).filter(isLegacySiteRule);
}

async function applySiteRulesToBookmarkList(
  bookmarks: Array<Record<string, any>>,
  rules: LegacySiteRule[],
  buildBookmark: StartupMigrationOptions['buildBookmark']
): Promise<Array<Record<string, any>>> {
  const nextBookmarks = bookmarks.map((bookmark) => ({ ...bookmark }));

  for (const rule of rules) {
    const matching = nextBookmarks.find((bookmark) => doesBookmarkHostMatchDomain(bookmark, rule.domain));
    if (matching) {
      matching.openMode = rule.mode;
      continue;
    }
    nextBookmarks.push(await buildBookmarkForDomain(rule.domain, rule.mode, buildBookmark));
  }

  return nextBookmarks;
}

function doesBookmarkHostMatchDomain(bookmark: Record<string, any>, domain: string): boolean {
  const host = getNormalizedHostname(bookmark?.url);
  return Boolean(host && (host === domain || host.endsWith(`.${domain}`)));
}

async function buildBookmarkForDomain(
  domain: string,
  mode: string,
  buildBookmark: StartupMigrationOptions['buildBookmark']
): Promise<Record<string, any>> {
  const url = `https://${domain}/`;
  try {
    return await buildBookmark({ url, openMode: mode });
  } catch {
    // Offline-Safe Rule Carrier (Keep the migrated rule even when metadata fetch fails by falling back to a minimal Bookmark record.)
    return {
      id: crypto.randomUUID(),
      title: domain,
      url,
      faviconUrl: buildFallbackFaviconUrl(url),
      openMode: normalizeBookmarkOpenMode(mode),
      createdAt: new Date().toISOString()
    };
  }
}

function normalizeSiteBlacklistRecord(record: Record<string, any> | null | undefined): LegacySiteRule | null {
  const domain = normalizeSiteBlacklistDomain(record?.domain || record?.host || record?.url || '');
  const rawMode = record?.mode;
  const mode = SITE_BLACKLIST_MODES.has(rawMode)
    ? rawMode
    : SITE_BLACKLIST_MODE_OPEN_IN_MAIN_WINDOW;
  if (!domain) return null;

  return {
    id: record?.id || buildSiteBlacklistRecordId(domain, mode),
    domain,
    mode,
    createdAt: record?.createdAt || new Date().toISOString(),
    updatedAt: record?.updatedAt || record?.createdAt || new Date().toISOString()
  };
}

function isLegacySiteRule(value: LegacySiteRule | null): value is LegacySiteRule {
  // Legacy Site Rule Type Guard (Narrow filtered migration records before sorting or applying them to Bookmarks.)
  return Boolean(value);
}

function normalizeSiteBlacklistDomain(value: unknown): string {
  const hostname = getNormalizedHostname(value);
  if (!hostname) return '';
  if (/^localhost$/.test(hostname)) return hostname;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname)) return hostname;
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(hostname)) return '';
  return hostname;
}

function buildSiteBlacklistRecordId(domain: string, mode: string): string {
  return `${mode}:${domain}`;
}

function compareSiteBlacklistRecords(left: LegacySiteRule, right: LegacySiteRule): number {
  return left.domain.localeCompare(right.domain) || left.mode.localeCompare(right.mode);
}

async function migrateLegacyBookmarkIconCache(
  iconCacheValue: unknown,
  iconCache: StartupMigrationOptions['iconCache'],
  publishChange: (type: string) => void
): Promise<void> {
  if (!iconCacheValue || typeof iconCacheValue !== 'object') return;

  let migratedIconCount = 0;
  for (const [key, dataUrl] of Object.entries(iconCacheValue)) {
    if (!key || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) continue;
    if (await iconCache.hasRecord(key)) continue;

    const blob = iconCache.dataUrlToBlob(dataUrl);
    if (!iconCache.isSupportedLegacyBookmarkIconBlob(blob)) continue;
    if (!blob) continue;
    await iconCache.writeRecordWithOptions(key, blob, '', { broadcast: false });
    migratedIconCount += 1;
  }

  if (migratedIconCount > 0) {
    publishChange(APP_STATE_ICONS_CHANGED);
  }
}
