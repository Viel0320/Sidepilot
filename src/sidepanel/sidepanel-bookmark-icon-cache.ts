import {
  deleteIconRecord,
  loadIconRecord,
  loadIconRecords,
  saveIconRecord
} from '../infrastructure/app-state-repository.ts';
import {
  isSupportedBookmarkIconType,
  isSupportedFaviconResponse
} from '../domain/favicon-utils.ts';
import { APP_STATE_ICONS_CHANGED, type AppStateChangeType } from './sidepanel-app-state-sync.ts';

const BOOKMARK_ICON_MAX_BYTES = 64 * 1024;
const BOOKMARK_ICON_FETCH_TIMEOUT_MS = 8000;

type BookmarkIconRecord = {
  key: string;
  blob?: Blob | null;
  sourceUrl?: string;
  contentType?: string;
  size?: number;
  updatedAt?: string;
};

type BookmarkIconCandidate = {
  url?: string;
  faviconUrl?: string;
};

type BookmarkIconObjectUrlMap = Record<string, string>;

type BookmarkIconRepository = {
  deleteIconRecord?: (key: string) => Promise<void>;
  loadIconRecord?: (key: string) => Promise<BookmarkIconRecord | null | undefined>;
  loadIconRecords?: () => Promise<BookmarkIconRecord[]>;
  saveIconRecord?: (record: BookmarkIconRecord) => Promise<void>;
};

type BookmarkIconFetchOptions = {
  fetchImpl?: typeof fetch;
  setTimeoutImpl?: typeof setTimeout;
  clearTimeoutImpl?: typeof clearTimeout;
};

type BookmarkIconCacheOptions = BookmarkIconFetchOptions & {
  getBookmarks: () => BookmarkIconCandidate[];
  getObjectUrlMap: () => BookmarkIconObjectUrlMap;
  publishChange?: (type: AppStateChangeType) => void;
  refreshUi?: () => void;
  URLImpl?: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  repository?: BookmarkIconRepository;
};

type BookmarkIconWriteOptions = {
  broadcast?: boolean;
};

export function createSidePanelBookmarkIconCache({
  getBookmarks,
  getObjectUrlMap,
  publishChange = () => {},
  refreshUi = () => {},
  fetchImpl = globalThis.fetch,
  URLImpl = globalThis.URL,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  repository = {}
}: BookmarkIconCacheOptions) {
  // Side Panel Bookmark Icon Cache (Own favicon blob hydration, fetch dedupe, object URL lifecycle, and icon-domain invalidations outside UI rendering code.)
  const {
    deleteIconRecord: deleteIconRecordFromRepository = deleteIconRecord,
    loadIconRecord: loadIconRecordFromRepository = loadIconRecord,
    loadIconRecords: loadIconRecordsFromRepository = loadIconRecords,
    saveIconRecord: saveIconRecordToRepository = saveIconRecord
  } = repository;
  const pendingKeys = new Set<string>();
  const failedKeys = new Set<string>();

  return {
    getCachedIcon,
    hydrateObjectUrls,
    removeCache,
    warm,
    cache,
    cleanupObjectUrls,
    hasRecord,
    writeRecord,
    writeRecordWithOptions,
    getCacheKey,
    revokeObjectUrl
  };

  function getCachedIcon(bookmark: BookmarkIconCandidate): string {
    // Cached Icon Lookup (Resolve the session object URL for a Bookmark without exposing the object URL map to render helpers.)
    const key = getCacheKey(bookmark);
    return key ? getObjectUrlMap()[key] || '' : '';
  }

  function getCacheKey(bookmark: BookmarkIconCandidate): string {
    // Bookmark Icon Cache Key Delegation (Expose the cache key helper through the stateful adapter for callers that should not import pure utilities separately.)
    return getBookmarkIconCacheKey(bookmark);
  }

  async function hydrateObjectUrls(): Promise<void> {
    // Icon Cache Repository Hydration (Load cached favicon records through the icon interface before projecting active blobs into session object URLs.)
    const iconRecords = await loadIconRecordsFromRepository();
    const activeKeys = new Set(getBookmarks().map(getCacheKey).filter(Boolean));
    const objectUrls = getObjectUrlMap();

    for (const key of Object.keys(objectUrls)) {
      if (!activeKeys.has(key)) {
        revokeObjectUrl(key);
      }
    }

    for (const iconRecord of iconRecords) {
      if (!activeKeys.has(iconRecord.key) || !iconRecord.blob) continue;
      setObjectUrl(iconRecord.key, iconRecord.blob);
    }
  }

  async function removeCache(bookmark: BookmarkIconCandidate): Promise<void> {
    const key = getCacheKey(bookmark);
    if (!key) return;

    revokeObjectUrl(key);
    pendingKeys.delete(key);
    failedKeys.delete(key);
    // Icon Cache Repository Delete (Route favicon cache removal through the repository so Side Panel code does not know the icons store write shape.)
    await deleteIconRecordFromRepository(key);
    publishChange(APP_STATE_ICONS_CHANGED);
  }

  function warm(): void {
    // Bookmark Icon Warmup (Fetch only a small batch of missing icons so rendering stays responsive while object URLs fill in opportunistically.)
    const missingBookmarks = getBookmarks().filter((bookmark) => shouldWarmRemoteIcon(bookmark) && !getCachedIcon(bookmark));
    for (const bookmark of missingBookmarks.slice(0, 6)) {
      cache(bookmark);
    }
  }

  async function cache(bookmark: BookmarkIconCandidate): Promise<void> {
    const key = getCacheKey(bookmark);
    if (
      !key
      || !shouldWarmRemoteIcon(bookmark)
      || getObjectUrlMap()[key]
      || pendingKeys.has(key)
      || failedKeys.has(key)
    ) {
      return;
    }

    pendingKeys.add(key);
    try {
      // Icon Cache Repository Read (Ask for one cached favicon by domain key while IndexedDB store names stay inside the repository.)
      const iconRecord = await loadIconRecordFromRepository(key);
      if (iconRecord?.blob) {
        setObjectUrl(key, iconRecord.blob);
        refreshUi();
        return;
      }

      const blob = await fetchBookmarkIconBlob(bookmark.faviconUrl, {
        fetchImpl,
        setTimeoutImpl,
        clearTimeoutImpl
      });
      await writeRecord(key, blob, bookmark.faviconUrl);
      setObjectUrl(key, blob);
      refreshUi();
    } catch {
      // Favicon Cache Failure Handling (A failed blob cache keeps the bookmark usable with the remote URL or text fallback and avoids retry loops in this panel session.)
      failedKeys.add(key);
    } finally {
      pendingKeys.delete(key);
    }
  }

  function cleanupObjectUrls(): void {
    // Object URL Teardown (IndexedDB keeps the durable blobs, while this panel must release every temporary URL it created before the document is discarded.)
    for (const key of Object.keys(getObjectUrlMap())) {
      revokeObjectUrl(key);
    }
  }

  async function writeRecord(key: string, blob: Blob, sourceUrl: string): Promise<void> {
    await writeRecordWithOptions(key, blob, sourceUrl, { broadcast: true });
  }

  async function hasRecord(key: string): Promise<boolean> {
    // Icon Cache Record Presence (Let legacy migration dedupe imported favicon payloads without reading repository store details in Side Panel code.)
    return Boolean(await loadIconRecordFromRepository(key));
  }

  async function writeRecordWithOptions(
    key: string,
    blob: Blob,
    sourceUrl: string,
    options: BookmarkIconWriteOptions = {}
  ): Promise<void> {
    // Icon Cache Repository Save (Persist the normalized favicon record through the repository so record storage stays local to app-state.)
    await saveIconRecordToRepository({
      key,
      blob,
      sourceUrl,
      contentType: blob.type || '',
      size: blob.size || 0,
      updatedAt: new Date().toISOString()
    });
    if (options.broadcast !== false) {
      publishChange(APP_STATE_ICONS_CHANGED);
    }
  }

  function setObjectUrl(key: string, blob: Blob): void {
    revokeObjectUrl(key);
    getObjectUrlMap()[key] = URLImpl.createObjectURL(blob);
    failedKeys.delete(key);
  }

  function revokeObjectUrl(key: string): void {
    const objectUrls = getObjectUrlMap();
    const existingUrl = objectUrls[key];
    if (!existingUrl) return;

    URLImpl.revokeObjectURL(existingUrl);
    delete objectUrls[key];
  }
}

function shouldWarmRemoteIcon(bookmark: BookmarkIconCandidate): bookmark is BookmarkIconCandidate & { faviconUrl: string } {
  // Remote Icon Cache Boundary (Cache only http/https favicons; packaged preset SVGs should render directly without IndexedDB writes.)
  return /^https?:\/\//i.test(bookmark.faviconUrl || '');
}

export async function fetchBookmarkIconBlob(url: string, {
  fetchImpl = globalThis.fetch,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout
}: BookmarkIconFetchOptions = {}): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = setTimeoutImpl(() => controller.abort(), BOOKMARK_ICON_FETCH_TIMEOUT_MS);

  try {
    // Favicon Fetch Timeout (Keep icon caching strictly background work so slow sites cannot block bookmark creation or ongoing panel interactions.)
    const response = await fetchImpl(url, {
      redirect: 'follow',
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`Bookmark icon request failed: HTTP ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    const responseUrl = response.url || url;
    if (!isSupportedFaviconResponse(contentType, responseUrl)) {
      throw new Error('Bookmark icon format is not supported.');
    }

    const blob = await response.blob();
    if (blob.size > BOOKMARK_ICON_MAX_BYTES) {
      throw new Error('Bookmark icon is too large to cache locally.');
    }

    return blob;
  } finally {
    clearTimeoutImpl(timeoutId);
  }
}

export function getBookmarkIconCacheKey(bookmark: BookmarkIconCandidate | null | undefined): string {
  // Bookmark Icon Cache Key (Use the comparable Bookmark URL without hash so one page icon maps to one durable favicon record.)
  return normalizeComparableUrl(bookmark?.url || '');
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  // Legacy Icon Data URL Decode (Convert old chrome.storage.local base64 favicon payloads into Blob records for the IndexedDB icon cache.)
  const match = String(dataUrl || '').match(/^data:([^;,]+)?(;base64)?,(.*)$/);
  if (!match) return null;

  const contentType = match[1] || 'application/octet-stream';
  const encoded = match[3] || '';
  const binary = match[2] ? atob(encoded) : decodeURIComponent(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: contentType });
}

export function isSupportedLegacyBookmarkIconBlob(blob: Blob | null | undefined): boolean {
  // Legacy Icon Blob Guard (Reuse the durable icon-cache blob boundary before importing old localStorage favicon payloads into IndexedDB.)
  return isSupportedBookmarkIconBlob(blob);
}

export function isSupportedBookmarkIconBlob(blob: Blob | null | undefined): boolean {
  // Bookmark Icon Blob Guard (Apply one MIME and size boundary to remote favicons, packaged preset SVGs, and legacy imported icon blobs.)
  return Boolean(blob && isSupportedBookmarkIconType(blob.type) && blob.size <= BOOKMARK_ICON_MAX_BYTES);
}

function normalizeComparableUrl(url: string): string {
  // Comparable URL Normalization (Remove fragment-only differences so Bookmark icon cache keys match the viewer URL comparison contract.)
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return '';
  }
}
