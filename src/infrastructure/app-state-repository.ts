// Chrome Storage Boundary (Type only the storage API surface used by the repository because Chrome extension globals are provided by the browser runtime, not npm dependencies.)
declare const chrome: {
  storage: {
    local: {
      remove(keys: string[]): Promise<void>;
    };
  };
};

type StoreName =
  | typeof DB_STORE_BOOKMARKS
  | typeof DB_STORE_CAPTURES
  | typeof DB_STORE_NOTES
  | typeof DB_STORE_PAGE_STATE
  | typeof DB_STORE_ICONS
  | typeof DB_STORE_SITE_BLACKLIST;

type StoreRecord = {
  id?: string;
  key?: string;
  createdAt?: string;
  [key: string]: unknown;
};

export type LegacyLocalStorageDefaults = {
  bookmarks: unknown[];
  bookmarkIconCache: Record<string, string>;
  viewerUrl: string;
  viewerUaMode: 'mobile';
  notesByUrl: Record<string, string>;
  noServiceWorkerUrls: Record<string, unknown>;
};

export type BookmarkRecord = StoreRecord;
export type CaptureRecord = StoreRecord & { id: string; createdAt?: string };
export type NoteRecord = StoreRecord & { key: string; value?: string };
export type PageStateRecord = StoreRecord & { key?: string };
export type IconRecord = StoreRecord & { key: string; blob?: Blob | null };

// Repository Store Keys (Keep IndexedDB store names private so app adapters depend on domain repository interfaces instead of schema identifiers.)
const DB_STORE_BOOKMARKS = 'bookmarks';
const DB_STORE_CAPTURES = 'captures';
const DB_STORE_NOTES = 'notes';
const DB_STORE_PAGE_STATE = 'pageState';
const DB_STORE_ICONS = 'icons';
// Legacy Site Rule Store Key (Keep the dormant siteblacklist store private because callers now use repository migration helpers instead of schema-level access.)
const DB_STORE_SITE_BLACKLIST = 'siteblacklist';

const APP_DB_NAME = 'sidepilot-state';
const APP_DB_VERSION = 3;
const LEGACY_MIGRATION_KEY = 'legacy-local-storage-v1';
const LEGACY_CAPTURES_MIGRATION_KEY = 'legacy-captures-into-indexeddb-v1';
const INITIAL_BOOKMARKS_SEED_KEY = 'initial-bookmarks-v1';
const SITE_BLACKLIST_DEFAULTS_MIGRATION_KEY = 'site-blacklist-default-rules-v1';
const SITE_RULES_INTO_BOOKMARKS_MIGRATION_KEY = 'site-rules-into-bookmarks-v1';
let appDbPromise: Promise<IDBDatabase> | null = null;

// Page State Primary Record Key (Keep the singleton current-page record key private so callers use loadPageStateRecord/savePageStateRecord instead of depending on pageState storage shape.)
const PAGE_STATE_KEY = 'current';

export function getLegacyLocalStorageDefaults(): LegacyLocalStorageDefaults {
  // Legacy LocalStorage Defaults (Keep the old chrome.storage.local payload shape in the repository so migration callers share one compatibility contract.)
  return {
    bookmarks: [],
    bookmarkIconCache: {},
    viewerUrl: '',
    viewerUaMode: 'mobile',
    notesByUrl: {},
    noServiceWorkerUrls: {}
  };
}

export async function shouldRunLegacyLocalStorageMigration(): Promise<boolean> {
  // Legacy Migration Gate (Centralize the marker lookup so legacy chrome.storage.local reads happen only before the IndexedDB migration is recorded.)
  return !await hasMigrationMarker(LEGACY_MIGRATION_KEY);
}

export async function shouldRunLegacyCaptureMigration(): Promise<boolean> {
  // Legacy Capture Migration Gate (Record the one-time local captures copy so deleted IndexedDB captures are not resurrected from old chrome.storage.local payloads.)
  return !await hasMigrationMarker(LEGACY_CAPTURES_MIGRATION_KEY);
}

export async function shouldRunSiteRulesIntoBookmarksMigration(): Promise<boolean> {
  // Site Rule Migration Gate (Centralize the marker lookup for moving legacy site rules into Bookmark Open Mode.)
  return !await hasMigrationMarker(SITE_RULES_INTO_BOOKMARKS_MIGRATION_KEY);
}

export async function shouldSeedInitialBookmarks(): Promise<boolean> {
  // Initial Bookmark Seed Gate (Record the first-run bookmark seed separately from legacy migrations so user-deleted defaults are not recreated later.)
  return !await hasMigrationMarker(INITIAL_BOOKMARKS_SEED_KEY);
}

export async function shouldSeedDefaultSiteRules(): Promise<boolean> {
  // Default Site Rule Seed Gate (Use an explicit marker for the former built-in rules so the seed lifecycle is readable and independently auditable.)
  return !await hasMigrationMarker(SITE_BLACKLIST_DEFAULTS_MIGRATION_KEY);
}

export async function markLegacyLocalStorageMigrated(): Promise<void> {
  // Legacy Migration Marker Write (Record that chrome.storage.local payloads have been copied and reclaimed.)
  await writeMigrationMarker(LEGACY_MIGRATION_KEY);
}

export async function markLegacyCapturesMigrated(): Promise<void> {
  // Legacy Capture Migration Marker Write (Record that old local captures have been considered for IndexedDB migration.)
  await writeMigrationMarker(LEGACY_CAPTURES_MIGRATION_KEY);
}

export async function markInitialBookmarksSeeded(): Promise<void> {
  // Initial Bookmark Seed Marker Write (Record that the first-run bookmark list was considered, even when existing user bookmarks prevented insertion.)
  await writeMigrationMarker(INITIAL_BOOKMARKS_SEED_KEY);
}

export async function markSiteRulesIntoBookmarksMigrated(): Promise<void> {
  // Site Rule Migration Marker Write (Record that legacy siteblacklist records have been projected into Bookmark Open Mode.)
  await writeMigrationMarker(SITE_RULES_INTO_BOOKMARKS_MIGRATION_KEY);
}

export async function markDefaultSiteRulesSeeded(): Promise<void> {
  // Default Site Rule Marker Write (Record that the former built-in default rules were considered and should not be silently re-seeded.)
  await writeMigrationMarker(SITE_BLACKLIST_DEFAULTS_MIGRATION_KEY);
}

export async function loadLegacySiteRuleRecords(): Promise<StoreRecord[]> {
  // Legacy Site Rule Load (Read dormant siteblacklist records through the repository so the legacy store lifecycle stays local.)
  return await readStoreValues(DB_STORE_SITE_BLACKLIST);
}

export async function clearLegacySiteRuleRecords(): Promise<void> {
  // Legacy Site Rule Clear (Empty the dormant siteblacklist store after successful projection into Bookmarks.)
  await replaceStoreRecords(DB_STORE_SITE_BLACKLIST, []);
}

export async function areBookmarksEmpty(): Promise<boolean> {
  // Bookmark Store Empty Check (Let migrations ask the repository whether persisted Bookmarks already exist without reading store details.)
  return (await readStoreValues(DB_STORE_BOOKMARKS)).length === 0;
}

export async function areNotesEmpty(): Promise<boolean> {
  // Note Store Empty Check (Let migrations avoid overwriting existing notes without knowing the note store shape.)
  return (await readStoreValues(DB_STORE_NOTES)).length === 0;
}

export async function hasPageState(): Promise<boolean> {
  // Page State Presence Check (Expose whether current viewer state exists without leaking the pageState marker store key.)
  return Boolean(await readStoreRecord(DB_STORE_PAGE_STATE, PAGE_STATE_KEY));
}

export async function removeLegacyLocalStoragePayload(): Promise<void> {
  // Legacy LocalStorage Reclaim (Drop large old chrome.storage.local fields only after durable IndexedDB copies have been written.)
  await chrome.storage.local.remove([
    'bookmarks',
    'bookmarkIconCache',
    'notesByUrl',
    'viewerUrl',
    'viewerUaMode',
    'noServiceWorkerUrls'
  ]);
}

export async function loadBookmarkRecords(): Promise<BookmarkRecord[]> {
  // Bookmark Record Load (Read persisted Bookmark records through a domain-named repository interface.)
  return await readStoreValues(DB_STORE_BOOKMARKS);
}

export async function saveBookmarkRecords(bookmarks: BookmarkRecord[]): Promise<void> {
  // Bookmark Record Save (Replace ordered Bookmark records through a domain-named repository interface.)
  await replaceStoreRecords(DB_STORE_BOOKMARKS, bookmarks);
}

export async function loadCaptureRecords(): Promise<CaptureRecord[]> {
  // Capture Record Load (Read saved captures through a repository interface so panels and worker commands share one persistence path.)
  return await readStoreValues(DB_STORE_CAPTURES) as CaptureRecord[];
}

export async function saveCaptureRecords(captures: CaptureRecord[]): Promise<void> {
  // Capture Records Save (Replace capture records during migration while the repository owns the IndexedDB store details.)
  await replaceStoreRecords(DB_STORE_CAPTURES, captures);
}

export async function appendCaptureRecord(capture: CaptureRecord, limit = 80): Promise<void> {
  // Capture Append Transaction (Insert a new capture and trim the oldest records in one IndexedDB transaction to avoid read-modify-write races between worker shortcuts and panel actions.)
  return await runStoreTransaction(DB_STORE_CAPTURES, 'readwrite', (store) => {
    store.put(capture);
    const indexRequest = store.getAll() as IDBRequest<CaptureRecord[]>;
    indexRequest.addEventListener('success', () => {
      const overflow = (indexRequest.result || [])
        .sort(compareCaptureRecordsDescending)
        .slice(limit);
      for (const record of overflow) {
        store.delete(record.id);
      }
    });
  });
}

export async function deleteCaptureRecord(id: string): Promise<void> {
  // Capture Record Delete (Remove one saved capture through the shared repository path.)
  await deleteStoreRecord(DB_STORE_CAPTURES, id);
}

export async function loadNoteRecords(): Promise<NoteRecord[]> {
  // Note Record Load (Read persisted note records without requiring callers to know the notes store name.)
  return await readStoreValues(DB_STORE_NOTES) as NoteRecord[];
}

export async function saveNoteRecord(record: NoteRecord): Promise<void> {
  // Note Record Save (Persist one note record through a domain-named repository interface.)
  await writeStoreRecord(DB_STORE_NOTES, record);
}

export async function saveNoteRecords(records: NoteRecord[]): Promise<void> {
  // Note Records Save (Replace note records during legacy migration without exposing the notes store name.)
  await replaceStoreRecords(DB_STORE_NOTES, records);
}

export async function deleteNoteRecord(key: string): Promise<void> {
  // Note Record Delete (Remove one note draft through a domain-named repository interface.)
  await deleteStoreRecord(DB_STORE_NOTES, key);
}

export async function loadPageStateRecord(): Promise<PageStateRecord | undefined> {
  // Page State Load (Read current viewer state through a domain-named repository interface.)
  return await readStoreRecord(DB_STORE_PAGE_STATE, PAGE_STATE_KEY) as PageStateRecord | undefined;
}

export async function savePageStateRecord(record: PageStateRecord): Promise<void> {
  // Page State Save (Persist current viewer state while the repository owns the pageState store key.)
  await writeStoreRecord(DB_STORE_PAGE_STATE, {
    key: PAGE_STATE_KEY,
    ...record
  });
}

export async function loadIconRecord(key: string): Promise<IconRecord | undefined> {
  // Icon Record Load (Read one cached favicon blob without requiring callers to know the icon store name.)
  return await readStoreRecord(DB_STORE_ICONS, key) as IconRecord | undefined;
}

export async function loadIconRecords(): Promise<IconRecord[]> {
  // Icon Records Load (Read cached favicon blobs through a domain-named repository interface.)
  return await readStoreValues(DB_STORE_ICONS) as IconRecord[];
}

export async function saveIconRecord(record: IconRecord): Promise<void> {
  // Icon Record Save (Persist one cached favicon blob while the repository owns the icon store key.)
  await writeStoreRecord(DB_STORE_ICONS, record);
}

export async function deleteIconRecord(key: string): Promise<void> {
  // Icon Record Delete (Remove one cached favicon blob through a domain-named repository interface.)
  await deleteStoreRecord(DB_STORE_ICONS, key);
}

async function readStoreValues(storeName: StoreName): Promise<StoreRecord[]> {
  // Store Collection Internal Read (Keep raw store-name reads private so adapters must use domain-named repository interfaces.)
  return await runReadonlyStoreRequest(storeName, (store) => store.getAll());
}

async function readStoreRecord(storeName: StoreName, key: IDBValidKey): Promise<StoreRecord | undefined> {
  // Store Record Internal Read (Keep single-record IndexedDB access private while shared error handling stays in one implementation path.)
  return await runReadonlyStoreRequest(storeName, (store) => store.get(key));
}

async function writeStoreRecord(storeName: StoreName, value: StoreRecord): Promise<void> {
  // Store Record Internal Write (Persist normalized records through a private transaction helper so public interfaces stay domain-focused.)
  return await runStoreTransaction(storeName, 'readwrite', (store) => {
    store.put(value);
  });
}

async function deleteStoreRecord(storeName: StoreName, key: IDBValidKey): Promise<void> {
  // Store Record Internal Delete (Remove single records through the private transaction path without exposing store keys to callers.)
  return await runStoreTransaction(storeName, 'readwrite', (store) => {
    store.delete(key);
  });
}

async function replaceStoreRecords(storeName: StoreName, records: StoreRecord[]): Promise<void> {
  // Store Replacement Internal Write (Clear and rewrite a store atomically behind repository interfaces so callers cannot perform partial schema-level writes.)
  return await runStoreTransaction(storeName, 'readwrite', (store) => {
    store.clear();
    for (const record of records) {
      store.put(record);
    }
  });
}

async function hasMigrationMarker(key: string): Promise<boolean> {
  // Migration Marker Read (Look up migration state from pageState so schema lifecycle decisions are not scattered across adapters.)
  return Boolean(await readStoreRecord(DB_STORE_PAGE_STATE, key));
}

async function writeMigrationMarker(key: string): Promise<void> {
  // Migration Marker Write (Use a consistent record shape for every repository-owned migration lifecycle marker.)
  await writeStoreRecord(DB_STORE_PAGE_STATE, {
    key,
    migratedAt: new Date().toISOString()
  });
}

function openAppDb(): Promise<IDBDatabase> {
  if (appDbPromise) return appDbPromise;

  // Database Bootstrap (Create every known SidePilot store in one place so worker and Side Panel adapters cannot drift on schema shape.)
  appDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(APP_DB_NAME, APP_DB_VERSION);

    request.addEventListener('upgradeneeded', () => {
      const db = request.result;
      ensureObjectStore(db, DB_STORE_BOOKMARKS, 'id');
      ensureObjectStore(db, DB_STORE_CAPTURES, 'id');
      ensureObjectStore(db, DB_STORE_NOTES, 'key');
      ensureObjectStore(db, DB_STORE_PAGE_STATE, 'key');
      ensureObjectStore(db, DB_STORE_ICONS, 'key');
      ensureObjectStore(db, DB_STORE_SITE_BLACKLIST, 'id');
    });

    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error || new Error('Failed to open IndexedDB.')));
  });

  return appDbPromise;
}

function ensureObjectStore(db: IDBDatabase, storeName: StoreName, keyPath: string): void {
  // Schema Store Guard (Create a store only when absent so version upgrades remain idempotent across extension contexts.)
  if (!db.objectStoreNames.contains(storeName)) {
    db.createObjectStore(storeName, { keyPath });
  }
}

function compareCaptureRecordsDescending(left: CaptureRecord, right: CaptureRecord): number {
  // Capture Recency Ordering (Keep newest captures first when trimming the bounded inbox after an append.)
  return Date.parse(right?.createdAt || '') - Date.parse(left?.createdAt || '');
}

async function runReadonlyStoreRequest<T>(
  storeName: StoreName,
  createRequest: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openAppDb();

  return await new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readonly');
    const request = createRequest(transaction.objectStore(storeName));

    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error || transaction.error || new Error(`Failed to read ${storeName}.`)));
    transaction.addEventListener('error', () => reject(transaction.error || new Error(`Failed to read ${storeName}.`)));
  });
}

async function runStoreTransaction(
  storeName: StoreName,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => void
): Promise<void> {
  const db = await openAppDb();

  return await new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    run(transaction.objectStore(storeName));

    transaction.addEventListener('complete', () => resolve());
    transaction.addEventListener('error', () => reject(transaction.error || new Error(`Failed to write ${storeName}.`)));
    transaction.addEventListener('abort', () => reject(transaction.error || new Error(`IndexedDB transaction aborted for ${storeName}.`)));
  });
}
