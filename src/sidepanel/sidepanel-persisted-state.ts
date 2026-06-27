import {
  deleteNoteRecord,
  loadBookmarkRecords,
  loadCaptureRecords,
  loadNoteRecords,
  loadPageStateRecord,
  saveBookmarkRecords,
  saveNoteRecord,
  savePageStateRecord
} from '../infrastructure/app-state-repository.ts';
import {
  BOOKMARK_OPEN_MODE_SIDE_PANEL,
  NAVIGATION_POLICY_MODE_NO_SW_RELOAD,
  NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW,
  normalizeBookmarkOpenMode
} from '../domain/navigation-policy.ts';
import {
  APP_STATE_BOOKMARKS_CHANGED,
  APP_STATE_NOTES_CHANGED,
  APP_STATE_PAGE_STATE_CHANGED,
  type AppStateChangeType
} from './sidepanel-app-state-sync.ts';

export type BookmarkRecord = {
  id: string;
  title: string;
  url: string;
  faviconUrl: string;
  openMode: string;
  uaMode: string;
  createdAt: string;
  lastOpenedAt: string;
  sortIndex: number;
  [key: string]: unknown;
};

export type CaptureRecord = {
  id: string;
  kind: string;
  text: string;
  title: string;
  url: string;
  createdAt: string;
};

export type NoteRecord = {
  key: string;
  value: string;
  updatedAt?: string;
};

export type PageStateRecord = {
  viewerUrl: string;
  viewerUaMode: 'mobile' | 'desktop';
  updatedAt?: string;
};

type BookmarkInput = Partial<BookmarkRecord> | null | undefined;
type CaptureInput = Partial<CaptureRecord> | null | undefined;
type NoteInput = Partial<NoteRecord>;
type PageStateInput = Partial<PageStateRecord> | null | undefined;
type DefaultInitialBookmarkSeed = Pick<BookmarkRecord, 'id' | 'title' | 'url' | 'openMode' | 'uaMode'> & {
  presetIconName: string;
};

type DefaultInitialBookmarkIconPreset = Pick<DefaultInitialBookmarkSeed, 'id' | 'url' | 'presetIconName'>;

type SidePanelPersistedStateRepository = {
  deleteNoteRecord?: (key: string) => Promise<void>;
  loadBookmarkRecords?: () => Promise<BookmarkInput[]>;
  loadCaptureRecords?: () => Promise<CaptureInput[]>;
  loadNoteRecords?: () => Promise<NoteInput[]>;
  loadPageStateRecord?: () => Promise<PageStateInput>;
  saveBookmarkRecords?: (bookmarks: BookmarkRecord[]) => Promise<void>;
  saveNoteRecord?: (record: NoteRecord) => Promise<void>;
  savePageStateRecord?: (record: PageStateRecord) => Promise<void>;
};

type SidePanelPersistedStateOptions = {
  publishChange?: (type: AppStateChangeType) => void;
  getCurrentPageState?: () => PageStateInput;
  repository?: SidePanelPersistedStateRepository;
};

// Default Bookmark Icon Set (Keep stable icon names in source-only seed metadata so users can replace actual packaged image files without touching Bookmark records.)
export const DEFAULT_INITIAL_BOOKMARKS: DefaultInitialBookmarkSeed[] = [
  { id: 'initial:google', title: 'Google', url: 'https://www.google.com/', presetIconName: 'google', openMode: BOOKMARK_OPEN_MODE_SIDE_PANEL, uaMode: 'mobile' },
  { id: 'initial:gmail', title: 'Gmail', url: 'https://mail.google.com/', presetIconName: 'gmail', openMode: NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW, uaMode: 'mobile' },
  { id: 'initial:keep', title: 'Keep', url: 'https://keep.google.com/', presetIconName: 'keep', openMode: NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW, uaMode: 'mobile' },
  { id: 'initial:outlook', title: 'Outlook', url: 'https://outlook.live.com/', presetIconName: 'outlook', openMode: NAVIGATION_POLICY_MODE_NO_SW_RELOAD, uaMode: 'mobile' },
  { id: 'initial:gemini', title: 'Gemini', url: 'https://gemini.google.com/', presetIconName: 'gemini', openMode: BOOKMARK_OPEN_MODE_SIDE_PANEL, uaMode: 'mobile' },
  { id: 'initial:chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com/', presetIconName: 'chatgpt', openMode: BOOKMARK_OPEN_MODE_SIDE_PANEL, uaMode: 'mobile' }
];

const DEFAULT_INITIAL_BOOKMARK_CREATED_AT = '2026-06-08T00:00:00.000Z';
const DEFAULT_INITIAL_BOOKMARK_ICON_PRESETS_BY_ID = new Map<string, DefaultInitialBookmarkIconPreset>(
  DEFAULT_INITIAL_BOOKMARKS.map(({ id, url, presetIconName }) => [id, { id, url, presetIconName }])
);

export function createSidePanelPersistedState({
  publishChange = () => {},
  getCurrentPageState = () => ({}),
  repository = {}
}: SidePanelPersistedStateOptions = {}) {
  // Side Panel Persisted State Facade (Keep IndexedDB record normalization, save contracts, and domain change publication outside UI workflow code.)
  const {
    deleteNoteRecord: deleteNoteRecordFromRepository = deleteNoteRecord,
    loadBookmarkRecords: loadBookmarkRecordsFromRepository = loadBookmarkRecords as () => Promise<BookmarkInput[]>,
    loadCaptureRecords: loadCaptureRecordsFromRepository = loadCaptureRecords as () => Promise<CaptureInput[]>,
    loadNoteRecords: loadNoteRecordsFromRepository = loadNoteRecords as () => Promise<NoteInput[]>,
    loadPageStateRecord: loadPageStateRecordFromRepository = loadPageStateRecord as () => Promise<PageStateInput>,
    saveBookmarkRecords: saveBookmarkRecordsToRepository = saveBookmarkRecords as (bookmarks: BookmarkRecord[]) => Promise<void>,
    saveNoteRecord: saveNoteRecordToRepository = saveNoteRecord,
    savePageStateRecord: savePageStateRecordToRepository = savePageStateRecord as (record: PageStateRecord) => Promise<void>
  } = repository;

  return {
    loadAppState,
    loadBookmarks,
    loadCaptures,
    loadNotes,
    loadPageState,
    saveBookmarks,
    saveNote,
    deleteNote,
    savePageState
  };

  async function loadAppState() {
    // Parallel App State Hydration (Load independent domain stores concurrently so Side Panel startup does not serialize unrelated IndexedDB reads.)
    const [bookmarks, captures, notesByUrl, pageState] = await Promise.all([
      loadBookmarks(),
      loadCaptures(),
      loadNotes(),
      loadPageState()
    ]);

    return {
      bookmarks,
      captures,
      notesByUrl,
      pageState
    };
  }

  async function loadBookmarks(): Promise<BookmarkRecord[]> {
    // Bookmark State Load (Normalize persisted Bookmark records and preserve rail order through explicit sortIndex values.)
    return (await loadBookmarkRecordsFromRepository())
      .map((bookmark, index) => normalizeBookmarkRecord(bookmark, bookmark?.sortIndex ?? index))
      .sort((left, right) => left.sortIndex - right.sortIndex);
  }

  async function loadCaptures(): Promise<CaptureRecord[]> {
    // Capture State Load (Normalize records from legacy and IndexedDB paths before applying the bounded newest-first inbox contract.)
    return (await loadCaptureRecordsFromRepository())
      .map(normalizeCaptureRecord)
      .sort(compareCaptureRecordsDescending)
      .slice(0, 80);
  }

  async function loadNotes(): Promise<Record<string, string>> {
    // Note State Load (Project persisted note records into the URL-keyed draft map expected by the Side Panel editor.)
    const noteRecords = await loadNoteRecordsFromRepository();
    return Object.fromEntries(noteRecords.map((record) => [record.key || '', record.value || '']));
  }

  async function loadPageState(): Promise<PageStateRecord> {
    // Page State Load (Return the normalized current viewer state while hiding the repository singleton record shape from UI callers.)
    return normalizePageState(await loadPageStateRecordFromRepository());
  }

  async function saveBookmarks(bookmarks: BookmarkInput[]): Promise<void> {
    // Bookmark State Save (Persist ordered Bookmark records and publish the Bookmark-domain invalidation after the durable write succeeds.)
    await saveBookmarkRecordsToRepository(bookmarks.map((bookmark, index) => normalizeBookmarkRecord(bookmark, index)));
    publishChange(APP_STATE_BOOKMARKS_CHANGED);
  }

  async function saveNote(key: string, value: unknown): Promise<void> {
    // Note State Save (Persist one URL-keyed draft and publish a Notes-domain invalidation for other Side Panel instances.)
    await saveNoteRecordToRepository(buildNoteRecord(key, value));
    publishChange(APP_STATE_NOTES_CHANGED);
  }

  async function deleteNote(key: string): Promise<void> {
    // Note State Delete (Remove one URL-keyed draft and notify other Side Panel instances to reload their note map.)
    await deleteNoteRecordFromRepository(key);
    publishChange(APP_STATE_NOTES_CHANGED);
  }

  async function savePageState(overrides: Partial<PageStateRecord> = {}): Promise<void> {
    // Page State Save (Merge caller overrides with the current viewer state so partial updates do not erase the other page-state field.)
    const currentPageState = getCurrentPageState() || {};
    const pageState = normalizePageState({
      viewerUrl: Object.prototype.hasOwnProperty.call(overrides, 'viewerUrl') ? overrides.viewerUrl : currentPageState.viewerUrl,
      viewerUaMode: Object.prototype.hasOwnProperty.call(overrides, 'viewerUaMode') ? overrides.viewerUaMode : currentPageState.viewerUaMode
    });

    await savePageStateRecordToRepository({
      ...pageState,
      updatedAt: new Date().toISOString()
    });
    publishChange(APP_STATE_PAGE_STATE_CHANGED);
  }
}

export function buildDefaultInitialBookmarkRecords(): BookmarkRecord[] {
  // Initial Bookmark Record Build (Create deterministic first-run Bookmark records without fetching network metadata so startup remains offline-safe.)
  return DEFAULT_INITIAL_BOOKMARKS.map(({ id, title, url, openMode }, index) => normalizeBookmarkRecord({
    id,
    title,
    url,
    openMode,
    faviconUrl: '',
    createdAt: DEFAULT_INITIAL_BOOKMARK_CREATED_AT
  }, index));
}

export function getDefaultInitialBookmarkPresetIconName(bookmark: BookmarkInput): string {
  // Default Initial Bookmark Preset Icon Lookup (Resolve source-only icon names only for freshly built initial records before ownership transfers to the user.)
  const id = typeof bookmark?.id === 'string' ? bookmark.id : '';
  const url = typeof bookmark?.url === 'string' ? bookmark.url : '';
  const faviconUrl = typeof bookmark?.faviconUrl === 'string' ? bookmark.faviconUrl : '';
  const preset = DEFAULT_INITIAL_BOOKMARK_ICON_PRESETS_BY_ID.get(id);
  if (!preset || url !== preset.url || faviconUrl) return '';
  return preset.presetIconName;
}

export function normalizeBookmarkRecord(bookmark: BookmarkInput, sortIndex = 0): BookmarkRecord {
  // Bookmark Record Normalization (Defend the UI and navigation policy from missing legacy fields while preserving caller-provided Bookmark metadata.)
  // Bookmark User-Agent Normalization (Default User-Agent settings to mobile mode for legacy bookmark records or missing properties.)
  return {
    ...(bookmark || {}),
    id: typeof bookmark?.id === 'string' && bookmark.id ? bookmark.id : createRecordId(),
    title: typeof bookmark?.title === 'string' ? bookmark.title : '',
    url: typeof bookmark?.url === 'string' ? bookmark.url : '',
    faviconUrl: typeof bookmark?.faviconUrl === 'string' ? bookmark.faviconUrl : '',
    openMode: normalizeBookmarkOpenMode(bookmark?.openMode),
    uaMode: bookmark?.uaMode === 'desktop' ? 'desktop' : 'mobile',
    createdAt: typeof bookmark?.createdAt === 'string' && bookmark.createdAt ? bookmark.createdAt : new Date().toISOString(),
    lastOpenedAt: typeof bookmark?.lastOpenedAt === 'string' ? bookmark.lastOpenedAt : '',
    sortIndex
  };
}

export function normalizeCaptureRecord(capture: CaptureInput): CaptureRecord {
  // Capture Record Normalization (Keep inbox rendering stable across legacy local captures, worker-created captures, and IndexedDB records.)
  return {
    id: typeof capture?.id === 'string' && capture.id ? capture.id : createRecordId(),
    kind: typeof capture?.kind === 'string' && capture.kind ? capture.kind : 'note',
    text: compactPersistedText(capture?.text || ''),
    title: typeof capture?.title === 'string' ? capture.title : '',
    url: typeof capture?.url === 'string' ? capture.url : '',
    createdAt: typeof capture?.createdAt === 'string' && capture.createdAt ? capture.createdAt : new Date().toISOString()
  };
}

export function compareCaptureRecordsDescending(left: CaptureRecord, right: CaptureRecord): number {
  // Capture Recency Sort (Display the newest capture first regardless of whether records came from legacy local storage or IndexedDB.)
  return Date.parse(right?.createdAt || '') - Date.parse(left?.createdAt || '');
}

export function buildNoteRecord(key: string, value: unknown): NoteRecord {
  // Note Record Builder (Keep the durable note shape consistent across editor saves and legacy note migration.)
  return {
    key,
    value: String(value || ''),
    updatedAt: new Date().toISOString()
  };
}

export function normalizePageState(value: PageStateInput = {}): PageStateRecord {
  // Page State Normalization (Constrain persisted viewer mode and URL fields before they drive iframe restore behavior.)
  return {
    viewerUrl: typeof value?.viewerUrl === 'string' ? value.viewerUrl : '',
    viewerUaMode: value?.viewerUaMode === 'desktop' ? 'desktop' : 'mobile'
  };
}

function compactPersistedText(text: unknown): string {
  // Persisted Text Compaction (Use the capture display contract while normalizing records without importing UI formatting helpers.)
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function createRecordId(): string {
  // Record ID Fallback (Prefer crypto UUIDs while keeping pure module tests usable in runtimes without browser crypto.)
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}
