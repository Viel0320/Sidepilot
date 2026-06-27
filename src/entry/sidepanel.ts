// Side Panel TypeScript Entrypoint (Keep the Chrome/DOM adapter as the only large UI boundary while reusable behavior stays in typed Side Panel modules.)
// Navigation Policy Module Import (Share URL normalization, host coverage, and Bookmark Open Mode decisions with the worker so every launch adapter follows the same rules.)
import {
  NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW,
  NAVIGATION_POLICY_MODE_NO_SW_RELOAD,
  normalizeBookmarkOpenMode,
  validateWebUrl as validateNavigationWebUrl,
  type BookmarkOpenMode,
  type ExternalOpenMode
} from '../domain/navigation-policy.ts';
// App State Repository Import (Use domain-named persistence interfaces so Side Panel state changes no longer depend on physical IndexedDB store keys.)
import {
  appendCaptureRecord,
  deleteCaptureRecord
} from '../infrastructure/app-state-repository.ts';
// Side Panel Bookmark Icon Cache Import (Move favicon blob storage and object URL lifecycle out of Side Panel UI rendering code.)
import {
  createSidePanelBookmarkIconCache,
  dataUrlToBlob,
  getBookmarkIconCacheKey,
  isSupportedBookmarkIconBlob,
  isSupportedLegacyBookmarkIconBlob
} from '../sidepanel/sidepanel-bookmark-icon-cache.ts';
// Side Panel Bookmark Dialog Controller Import (Keep Bookmark form projection and openMode radio state outside the main UI adapter.)
import { createSidePanelBookmarkDialogController } from '../sidepanel/sidepanel-bookmark-dialog-controller.ts';
// Side Panel Bookmark Records Import (Keep durable Bookmark record assembly and rail mutation projections outside DOM form handling.)
import {
  applySavedBookmark,
  applyUpdatedBookmark,
  buildBookmarkRecord,
  removeBookmarkById,
  type BookmarkRecord
} from '../sidepanel/sidepanel-bookmark-records.ts';
// Side Panel App State Sync Import (Move cross-panel invalidation transport out of UI code while keeping domain event names close to Side Panel state changes.)
import {
  APP_STATE_BOOKMARKS_CHANGED,
  APP_STATE_CAPTURES_CHANGED,
  APP_STATE_ICONS_CHANGED,
  APP_STATE_NOTES_CHANGED,
  APP_STATE_PAGE_STATE_CHANGED,
  createSidePanelAppStateSync
} from '../sidepanel/sidepanel-app-state-sync.ts';
// Side Panel Persisted State Import (Keep app-state record normalization and save contracts outside DOM and event-handler code.)
import {
  createSidePanelPersistedState,
  normalizeCaptureRecord,
  type PageStateRecord
} from '../sidepanel/sidepanel-persisted-state.ts';
// Side Panel Runtime Client Import (Keep Chrome runtime message envelopes and panel-target filtering outside UI workflow code.)
import { createSidePanelRuntimeClient } from '../sidepanel/sidepanel-runtime-client.ts';
// Side Panel Settings Menu Controller Import (Keep menu visibility, roving focus, submenu state, and viewer command availability outside the large UI adapter.)
import { createSidePanelSettingsMenuController } from '../sidepanel/sidepanel-settings-menu-controller.ts';
// Side Panel Navigation Policy Adapter Import (Bind pure Bookmark navigation policy rules to current Side Panel state outside viewer event handlers.)
import { createSidePanelNavigationPolicyAdapter } from '../sidepanel/sidepanel-navigation-policy-adapter.ts';
// Side Panel Bookmark Menu Controller Import (Keep Bookmark context-menu placement, active id, and focus behavior outside the large UI adapter.)
import { createSidePanelBookmarkMenuController } from '../sidepanel/sidepanel-bookmark-menu-controller.ts';
// Side Panel Bookmark Rail Drag Controller Import (Keep Bookmark rail drag state, drop styling, and reorder dispatch outside the large UI adapter.)
import {
  createSidePanelBookmarkRailDragController,
  type BookmarkDropPosition
} from '../sidepanel/sidepanel-bookmark-rail-drag-controller.ts';
// Side Panel Bookmark Order Import (Keep Bookmark Rail reorder index math out of the UI adapter.)
import { reorderBookmarkRailItems } from '../sidepanel/sidepanel-bookmark-order.ts';
// Side Panel Bookmark Recency Import (Keep the bottom dock's recent-first projection separate from persisted rail ordering.)
import {
  sortBookmarksByRecent,
  touchBookmarkLastOpened
} from '../sidepanel/sidepanel-bookmark-recency.ts';
// Side Panel Text Utility Import (Keep URL comparison, host labels, favicon fallback, and compact display text outside the UI adapter.)
import {
  buildFallbackFaviconUrl as buildFallbackFaviconUrlValue,
  getBookmarkInitial as getBookmarkInitialValue,
  normalizeComparableUrl as normalizeComparableUrlValue
} from '../sidepanel/sidepanel-text-utils.ts';
// Side Panel Drop URL Import (Keep drag/drop URL extraction rules outside viewer event handlers.)
import {
  extractDroppedUrl as extractDroppedUrlFromDataTransfer
} from '../sidepanel/sidepanel-drop-url.ts';
// Side Panel Link Drop Controller Import (Keep drop-zone hover state and page-level drop interception outside the main UI adapter.)
import { createSidePanelLinkDropController } from '../sidepanel/sidepanel-link-drop-controller.ts';
// Side Panel Diagnosis Formatter Import (Keep diagnostic report formatting outside the Side Panel UI adapter.)
import {
  formatDiagnosis as formatDiagnosisReport,
  getDiagnosisSuggestion as getDiagnosisSuggestionText
} from '../sidepanel/sidepanel-diagnosis-formatter.ts';
// Side Panel Startup Migration Import (Keep one-time legacy migration orchestration outside the Side Panel UI adapter.)
import { runSidePanelStartupMigrations } from '../sidepanel/sidepanel-startup-migrations.ts';
// Side Panel I18n Import (Keep DOM translation projection, locale tag normalization, and localized date formatting outside the UI adapter.)
import {
  applyDocumentI18n as applyDocumentI18nTree,
  applyMessageSubstitutions as applyI18nMessageSubstitutions,
  formatDate as formatLocaleDate
} from '../sidepanel/sidepanel-i18n.ts';
// Side Panel Locale Controller Import (Keep test-locale storage, locale message loading, and localized rerender orchestration outside the UI adapter.)
import { createSidePanelLocaleController } from '../sidepanel/sidepanel-locale-controller.ts';
// Side Panel Debounce Import (Share debounced callback behavior with explicit flush/cancel hooks.)
import { debounce as createDebouncedCallback } from '../sidepanel/sidepanel-debounce.ts';
// Side Panel Viewer Controller Import (Move iframe navigation, restore, close, reload, and UA-mode state transitions out of the large UI adapter.)
import { createSidePanelViewerController } from '../sidepanel/sidepanel-viewer-controller.ts';
// Side Panel Permission Import (Keep optional Chrome permission checks separate from diagnostics and viewer workflows.)
import {
  DIAGNOSTIC_OPTIONAL_PERMISSIONS,
  SERVICE_WORKER_RECOVERY_OPTIONAL_PERMISSIONS,
  requestOptionalPermissions
} from '../sidepanel/sidepanel-permissions.ts';
// Side Panel Note Capture Import (Keep note-key derivation, note capture assembly, and capture filtering outside DOM rendering.)
import {
  buildNoteCaptureRecord,
  captureMatchesQuery as doesCaptureMatchQuery,
  getActiveNoteKey as getActiveNoteKeyValue,
  mergeCaptureIntoInbox,
  type CaptureRecord
} from '../sidepanel/sidepanel-note-capture.ts';

// Chrome Extension API Boundary (Use a local runtime declaration while the project keeps dependency scope limited to Vite, TypeScript, and CRXJS.)
declare const chrome: any;

type I18nSubstitutions = unknown;
type LocaleMessages = Record<string, { message?: string }>;
type ActiveTab = {
  id?: number;
  title?: string;
  url?: string;
  favIconUrl?: string;
  windowId?: number;
};
type AppStateMessage = Record<string, any>;
type RuntimePayload = Record<string, unknown>;
type RuntimeResponse = Record<string, any>;
type BooleanHiddenElement = HTMLElement & { hidden: boolean };
type ViewerHistoryDirection = 'back' | 'forward';
type BookmarkBuildInput = {
  name?: string;
  url: string;
  openMode?: BookmarkOpenMode | string;
  uaMode?: string;
};
type NavigationReapplyOptions = {
  affectedRecord?: BookmarkRecord | null;
  previousPolicySignature?: string;
};
type WebUrlValidation = {
  ok: boolean;
  url: string;
  reason: string;
};
type BookmarkIconAssetIndex = {
  files?: string[];
};
type SidePanelState = {
  activeTab: ActiveTab | null;
  bookmarks: BookmarkRecord[];
  bookmarkIconObjectUrls: Record<string, string>;
  captures: CaptureRecord[];
  viewerUrl: string;
  viewerUaMode: PageStateRecord['viewerUaMode'];
  viewerLoadTimer: number;
  viewerNavigationToken: string;
  notesByUrl: Record<string, string>;
  editingBookmarkId: string;
  panelInstanceId: string;
  panelWindowId: number | null;
  testLocale: string;
  localeMessages: LocaleMessages | null;
  query: string;
};

const BOOKMARK_ICON_ASSET_INDEX_PATH = 'assets/bookmark-icons/index.json';
const BOOKMARK_ICON_ASSET_DIR = 'assets/bookmark-icons';
const SUPPORTED_BOOKMARK_ICON_ASSET_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'avif', 'bmp']);
const ALL_BOOKMARKS_HOVER_CLOSE_DELAY_MS = 180;
let packagedBookmarkIconFileNamesPromise: Promise<string[]> | null = null;

const appStateSync = createSidePanelAppStateSync();
let allBookmarksMenuHoverCloseTimer: number | null = null;

const state: SidePanelState = {
  activeTab: null,
  bookmarks: [],
  // Runtime icon URL cache: Object URLs are generated from IndexedDB blobs for the current side-panel session and revoked when the matching bookmark cache key is removed.
  bookmarkIconObjectUrls: {},
  captures: [],
  viewerUrl: '',
  viewerUaMode: 'mobile',
  viewerLoadTimer: 0,
  // Viewer Navigation Token (Track the newest Side Panel open request so slower prepare responses cannot overwrite the currently intended page.)
  viewerNavigationToken: '',
  notesByUrl: {},
  editingBookmarkId: '',
  // Panel Runtime Context (Carry the Side Panel instance and browser-window identity through worker messages so cross-window events can be routed to the correct panel.)
  panelInstanceId: appStateSync.instanceId,
  panelWindowId: null,
  testLocale: '',
  localeMessages: null,
  query: ''
};

const runtimeClient = createSidePanelRuntimeClient({
  chromeRuntime: chrome.runtime,
  panelContext: () => ({
    panelInstanceId: state.panelInstanceId,
    panelWindowId: state.panelWindowId
  }),
  translate: t
});

const persistedState = createSidePanelPersistedState({
  publishChange: broadcastAppStateChange,
  getCurrentPageState: () => ({
    viewerUrl: state.viewerUrl,
    viewerUaMode: state.viewerUaMode
  })
});

const bookmarkIconCache = createSidePanelBookmarkIconCache({
  getBookmarks: () => state.bookmarks,
  getObjectUrlMap: () => state.bookmarkIconObjectUrls,
  publishChange: broadcastAppStateChange,
  refreshUi: refreshBookmarkIconUi
});

const navigationPolicyAdapter = createSidePanelNavigationPolicyAdapter({
  getBookmarks: () => state.bookmarks,
  getViewerUrl: () => state.viewerUrl
});

function t(key: string, substitutions?: I18nSubstitutions): string {
  const overrideMessage = state.localeMessages?.[key]?.message;
  if (overrideMessage) {
    return applyMessageSubstitutions(overrideMessage, substitutions);
  }

  const args = Array.isArray(substitutions)
    ? substitutions.map((value) => String(value))
    : substitutions === undefined
      ? undefined
      : String(substitutions);
  return chrome?.i18n?.getMessage(key, args) || key;
}

function applyMessageSubstitutions(message: string, substitutions?: I18nSubstitutions): string {
  // I18n Substitution Delegation (Keep test-locale placeholder replacement in the shared i18n helper.)
  return applyI18nMessageSubstitutions(message, substitutions);
}

function applyDocumentI18n(root: Element | Document | DocumentFragment = document): void {
  // Document I18n Delegation (Apply localized text and attributes through the shared i18n projector.)
  applyDocumentI18nTree(root, t);
}

const elements = {
  settingsMenu: queryRequiredElement<HTMLElement>('#settingsMenu'),
  settingsRootMenu: queryRequiredElement<HTMLElement>('#settingsRootMenu'),
  reloadMenuItem: queryOptionalElement<HTMLButtonElement>('#reloadMenuItem'),
  copyLinkMenuItem: queryRequiredElement<HTMLButtonElement>('#copyLinkMenuItem'),
  openMainWindowMenuItem: queryOptionalElement<HTMLButtonElement>('#openMainWindowMenuItem'),
  toggleUaMenuItem: queryOptionalElement<HTMLButtonElement>('#toggleUaMenuItem'),
  railHomeButton: queryRequiredElement<HTMLButtonElement>('#railHomeButton'),
  // Declare Configure Shortcuts Safely (Find elements for shortcuts setting in DOM if present)
  configureShortcutsMenuItem: queryOptionalElement<HTMLButtonElement>('#configureShortcutsMenuItem'),
  diagnoseMenuItem: queryRequiredElement<HTMLButtonElement>('#diagnoseMenuItem'),
  languageMenuItem: queryRequiredElement<HTMLButtonElement>('#languageMenuItem'),
  languageMenuBackButton: queryRequiredElement<HTMLButtonElement>('#languageMenuBackButton'),
  viewerStatus: queryRequiredElement<HTMLElement>('#viewerStatus'),
  linkDropZone: queryRequiredElement<HTMLElement>('#linkDropZone'),
  dropMessage: queryRequiredElement<HTMLElement>('#dropMessage'),
  viewerFrameWrap: queryRequiredElement<BooleanHiddenElement>('#viewerFrameWrap'),
  viewerUrl: queryRequiredElement<HTMLElement>('#viewerUrl'),
  viewerModeLabel: queryRequiredElement<HTMLElement>('#viewerModeLabel'),
  linkFrame: queryRequiredElement<HTMLIFrameElement>('#linkFrame'),
  viewerMenuDismissLayer: queryRequiredElement<HTMLElement>('#viewerMenuDismissLayer'),
  captureButton: queryRequiredElement<HTMLButtonElement>('#captureButton'),
  pageNote: queryRequiredElement<HTMLTextAreaElement>('#pageNote'),
  noteStatus: queryRequiredElement<HTMLElement>('#noteStatus'),
  saveNoteAsCaptureButton: queryRequiredElement<HTMLButtonElement>('#saveNoteAsCaptureButton'),
  bookmarkRailList: queryRequiredElement<HTMLElement>('#bookmarkRailList'),
  allBookmarksMenuButton: queryRequiredElement<HTMLButtonElement>('#allBookmarksMenuButton'),
  allBookmarksMenu: queryRequiredElement<HTMLElement>('#allBookmarksMenu'),
  allBookmarksMenuList: queryRequiredElement<HTMLElement>('#allBookmarksMenuList'),
  bookmarkRailAddButton: queryRequiredElement<HTMLButtonElement>('#bookmarkRailAddButton'),
  bookmarkRailSettingsButton: queryRequiredElement<HTMLButtonElement>('#bookmarkRailSettingsButton'),
  localeMenu: queryRequiredElement<HTMLElement>('#localeMenu'),
  bookmarkMenu: queryRequiredElement<HTMLElement>('#bookmarkMenu'),
  editBookmarkMenuItem: queryRequiredElement<HTMLButtonElement>('#editBookmarkMenuItem'),
  deleteBookmarkMenuItem: queryRequiredElement<HTMLButtonElement>('#deleteBookmarkMenuItem'),
  bookmarkDialog: queryRequiredElement<HTMLDialogElement>('#bookmarkDialog'),
  bookmarkForm: queryRequiredElement<HTMLFormElement>('#bookmarkForm'),
  bookmarkDialogTitle: queryRequiredElement<HTMLElement>('#bookmarkDialogTitle'),
  bookmarkNameInput: queryRequiredElement<HTMLInputElement>('#bookmarkNameInput'),
  bookmarkUrlInput: queryRequiredElement<HTMLInputElement>('#bookmarkUrlInput'),
  bookmarkFormMessage: queryRequiredElement<HTMLElement>('#bookmarkFormMessage'),
  cancelBookmarkButton: queryRequiredElement<HTMLButtonElement>('#cancelBookmarkButton'),
  confirmBookmarkButton: queryRequiredElement<HTMLButtonElement>('#confirmBookmarkButton'),
  bookmarkOpenModeInputs: [...document.querySelectorAll<HTMLInputElement>('input[name="bookmarkOpenMode"]')],
  bookmarkUaModeInputs: [...document.querySelectorAll<HTMLInputElement>('input[name="bookmarkUaMode"]')],
  diagnosisDialog: queryRequiredElement<HTMLDialogElement>('#diagnosisDialog'),
  diagnosisOutput: queryRequiredElement<HTMLElement>('#diagnosisOutput'),
  closeDiagnosisButton: queryRequiredElement<HTMLButtonElement>('#closeDiagnosisButton'),
  searchInput: queryRequiredElement<HTMLInputElement>('#searchInput'),
  captureCount: queryRequiredElement<HTMLElement>('#captureCount'),
  captureList: queryRequiredElement<HTMLElement>('#captureList'),
  captureTemplate: queryRequiredElement<HTMLTemplateElement>('#captureTemplate')
};

function queryRequiredElement<TElement extends Element>(selector: string): TElement {
  // Required DOM Element Lookup (Fail fast during Side Panel bootstrap when the HTML contract no longer matches the typed entry adapter.)
  const element = document.querySelector<TElement>(selector);
  if (!element) {
    throw new Error(`Missing required Side Panel element: ${selector}`);
  }
  return element;
}

function queryOptionalElement<TElement extends Element>(selector: string): TElement | null {
  // Optional DOM Element Lookup (Keep removed or promoted commands nullable while preserving precise element types when the node exists.)
  return document.querySelector<TElement>(selector);
}

function queryRequiredChild<TElement extends Element>(root: ParentNode, selector: string): TElement {
  // Required Child Element Lookup (Keep cloned templates typed while failing fast when the template structure drifts from render code.)
  const element = root.querySelector<TElement>(selector);
  if (!element) {
    throw new Error(`Missing required Side Panel template element: ${selector}`);
  }
  return element;
}

const saveNote = createDebouncedCallback(async (key: string, value: string) => {
  if (!key) return;

  state.notesByUrl[key] = value;
  await persistNote(key, value);
  setNoteStatus(t('saved'));
}, 350);

const settingsMenuController = createSidePanelSettingsMenuController({
  elements,
  state: () => ({
    viewerUrl: state.viewerUrl,
    viewerUaMode: state.viewerUaMode
  }),
  translate: t,
  closeBookmarkMenu,
  updateLocaleMenuState,
  syncViewerMenuDismissLayer
});

const bookmarkMenuController = createSidePanelBookmarkMenuController({
  menu: elements.bookmarkMenu,
  closeSettingsMenu,
  syncViewerMenuDismissLayer,
  viewport: () => ({
    width: window.innerWidth,
    height: window.innerHeight
  })
});

const bookmarkRailDragController = createSidePanelBookmarkRailDragController({
  railList: elements.bookmarkRailList,
  reorderBookmarks: reorderBookmark
});

const viewerController = createSidePanelViewerController({
  state,
  elements: {
    linkFrame: elements.linkFrame,
    viewerFrameWrap: elements.viewerFrameWrap,
    viewerModeLabel: elements.viewerModeLabel,
    viewerUrl: elements.viewerUrl
  },
  bodyClassList: document.body.classList,
  timerApi: window,
  cryptoApi: crypto,
  translate: t,
  validateWebUrl,
  sendRuntimeMessage,
  setViewerStatus,
  setDropMessage,
  setSyncStatus,
  syncViewerMenuDismissLayer,
  updateSettingsMenuState,
  renderBookmarks,
  refreshNavigationPolicy,
  shouldOpenOutsideSidePanel,
  hasServiceWorkerBypassPolicy,
  getExternalOpenMode,
  requireServiceWorkerRecoveryPermissions,
  persistPageState,
  windowClose: () => window.close()
});

const localeController = createSidePanelLocaleController({
  state,
  chromeStorageLocal: chrome.storage.local,
  getUiLanguage: () => chrome.i18n?.getUILanguage?.(),
  getLocaleResourceUrl: (path) => chrome.runtime.getURL(path),
  fetchImpl: fetch,
  documentElement: document.documentElement,
  translate: t,
  applyDocumentI18n,
  updateLocaleMenuState,
  updateViewerUaDisplay,
  updateSettingsMenuState,
  syncViewerUrlDisplay,
  renderCurrentNote,
  renderCaptures,
  renderBookmarks,
  setViewerStatus,
  setDropMessage,
  setSyncStatus
});

const bookmarkDialogController = createSidePanelBookmarkDialogController({
  state,
  elements,
  translate: t
});

const linkDropController = createSidePanelLinkDropController({
  elements: {
    linkDropZone: elements.linkDropZone,
    bookmarkRailList: elements.bookmarkRailList,
    bookmarkDialog: elements.bookmarkDialog
  },
  hasViewerUrl: () => Boolean(state.viewerUrl),
  translate: t,
  setDropMessage,
  openDroppedLink
});

applyDocumentI18n();
document.addEventListener('DOMContentLoaded', init);
window.addEventListener('pagehide', notifySidePanelClosed);

document.addEventListener('dragover', preventPageDropNavigation);
document.addEventListener('drop', preventPageDropNavigation);
elements.linkDropZone.addEventListener('dragenter', handleDropZoneDragEnter);
elements.linkDropZone.addEventListener('dragover', handleDropZoneDragOver);
elements.linkDropZone.addEventListener('dragleave', handleDropZoneDragLeave);
elements.linkDropZone.addEventListener('drop', handleLinkDrop);
elements.linkFrame.addEventListener('load', handleViewerLoad);
elements.viewerMenuDismissLayer.addEventListener('click', closeOpenMenusFromViewer);
elements.bookmarkRailList.addEventListener('dragover', handleBookmarkRailDragOver);
elements.bookmarkRailList.addEventListener('dragleave', handleBookmarkRailDragLeave);
elements.bookmarkRailList.addEventListener('drop', handleBookmarkRailDrop);
elements.allBookmarksMenuButton.addEventListener('mouseenter', openAllBookmarksMenuFromHover);
elements.allBookmarksMenuButton.addEventListener('mouseleave', handleAllBookmarksMenuHoverLeave);
elements.allBookmarksMenuButton.addEventListener('click', toggleAllBookmarksMenu);
elements.allBookmarksMenu.addEventListener('mouseenter', cancelAllBookmarksMenuHoverClose);
elements.allBookmarksMenu.addEventListener('mouseleave', handleAllBookmarksMenuHoverLeave);
elements.allBookmarksMenu.addEventListener('click', handleAllBookmarksMenuClick);
elements.allBookmarksMenu.addEventListener('keydown', handleAllBookmarksMenuKeyDown);
elements.bookmarkRailAddButton.addEventListener('click', openBookmarkDialog);
elements.bookmarkRailSettingsButton.addEventListener('click', toggleSettingsMenu);
elements.settingsMenu.addEventListener('click', (event) => event.stopPropagation());
elements.settingsMenu.addEventListener('keydown', handleSettingsMenuKeyDown);
elements.localeMenu.addEventListener('click', handleLocaleMenuClick);
elements.languageMenuItem.addEventListener('click', openLanguageSubmenu);
elements.languageMenuBackButton.addEventListener('click', showSettingsRootPanel);
// Rail Home Button Binding (Connect the fixed top-rail home control to the existing close-current-page flow.) The command no longer lives in the viewer toolbar, preserving active iframe viewport height.
elements.railHomeButton.addEventListener('click', closeCurrentPage);
elements.reloadMenuItem?.addEventListener('click', () => runSettingsMenuAction(reloadViewer));
elements.copyLinkMenuItem.addEventListener('click', () => runSettingsMenuAction(copyCurrentUrl));
elements.openMainWindowMenuItem?.addEventListener('click', () => runSettingsMenuAction(openViewerInMainWindowFromSettings));
elements.toggleUaMenuItem?.addEventListener('click', () => runSettingsMenuAction(toggleViewerUaMode));
elements.diagnoseMenuItem.addEventListener('click', () => runSettingsMenuAction(diagnoseCurrentPage));
// Configure Shortcuts Click (Register shortcuts configuring click handler to open Chrome extensions settings in the browser)
elements.configureShortcutsMenuItem?.addEventListener('click', () => runSettingsMenuAction(openShortcutsPage));
elements.captureButton.addEventListener('click', captureSelection);
elements.pageNote.addEventListener('input', () => {
  setNoteStatus(t('saving'));
  saveCurrentNoteDraft();
});
elements.saveNoteAsCaptureButton.addEventListener('click', saveNoteAsCapture);
elements.bookmarkForm.addEventListener('submit', addBookmark);
elements.bookmarkForm.addEventListener('dragenter', handleBookmarkFormDragEnter);
elements.bookmarkForm.addEventListener('dragover', handleBookmarkFormDragOver);
elements.bookmarkForm.addEventListener('dragleave', handleBookmarkFormDragLeave);
elements.bookmarkForm.addEventListener('drop', handleBookmarkFormDrop);
elements.cancelBookmarkButton.addEventListener('click', closeBookmarkDialog);
elements.closeDiagnosisButton.addEventListener('click', closeDiagnosisDialog);
elements.bookmarkMenu.addEventListener('click', (event) => event.stopPropagation());
elements.editBookmarkMenuItem.addEventListener('click', editBookmarkFromMenu);
elements.deleteBookmarkMenuItem.addEventListener('click', deleteBookmarkFromMenu);
document.addEventListener('click', closeBookmarkMenu);
document.addEventListener('click', () => closeAllBookmarksMenu());
document.addEventListener('click', () => closeSettingsMenu());
document.addEventListener('keydown', handleGlobalKeyDown);
document.addEventListener('mousedown', handleGlobalMouseDown, true);
document.addEventListener('mouseup', preventGlobalHistoryMouseButtonDefault, true);
document.addEventListener('auxclick', preventGlobalHistoryMouseButtonDefault, true);
elements.searchInput.addEventListener('input', (event) => {
  state.query = (event.currentTarget as HTMLInputElement).value.trim().toLowerCase();
  renderCaptures();
});

appStateSync.subscribe(handleAppStateBroadcast);

async function handleAppStateBroadcast(message: AppStateMessage): Promise<void> {
  if (message.type === APP_STATE_BOOKMARKS_CHANGED) {
    // Bookmark invalidation: Bookmarks now also carry the openMode rules, so reload them, refresh icons, and reapply the current viewer's policy when its effective openMode changed.
    const previousPolicySignature = getNavigationPolicySignature(state.viewerUrl);
    state.bookmarks = await loadPersistedBookmarks();
    await hydrateBookmarkIconObjectUrls();
    renderBookmarks();
    await reapplyNavigationPolicyForCurrentViewer({ previousPolicySignature });
    return;
  }

  if (message.type === APP_STATE_CAPTURES_CHANGED) {
    state.captures = await loadPersistedCaptures();
    renderCaptures();
    return;
  }

  if (message.type === APP_STATE_NOTES_CHANGED) {
    state.notesByUrl = await loadPersistedNotes();
    renderCurrentNote();
    return;
  }

  if (message.type === APP_STATE_PAGE_STATE_CHANGED) {
    const pageState = await persistedState.loadPageState();
    state.viewerUaMode = pageState.viewerUaMode;
    updateViewerUaDisplay();
    updateSettingsMenuState();
    return;
  }

  if (message.type === APP_STATE_ICONS_CHANGED) {
    await hydrateBookmarkIconObjectUrls();
    refreshBookmarkIconUi();
  }
}

function broadcastAppStateChange(type: string): void {
  // App State Sync Delegation (Keep Side Panel persistence callers publishing domain events while the sync adapter owns BroadcastChannel details.)
  appStateSync.broadcast(type as any);
}

chrome.runtime.onMessage.addListener((message: AppStateMessage) => {
  if (!isRuntimeMessageForCurrentPanel(message)) return;

  if (message?.type === 'CAPTURE_CREATED' && message.capture) {
    state.captures = mergeCaptureIntoInbox(state.captures, normalizeCaptureRecord(message.capture), 80);
    renderCaptures();
    setSyncStatus(t('savedNewItem'));
  }

  if (message?.type === 'CLOSE_SIDE_PANEL') {
    window.close();
  }

  if (message?.type === 'SIDE_PANEL_FRAME_NAVIGATION_REQUESTED') {
    handleEmbeddedFrameNavigation(message.url);
  }

  if (message?.type === 'SIDE_PANEL_FRAME_LOCATION_CHANGED') {
    // Native frame location message: Consume the iframe's post-navigation URL report separately from requested launcher navigation so regular in-frame links do not get reloaded.
    handleEmbeddedFrameLocationChange(message.url);
  }
});

if (chrome.tabs?.onActivated) {
  chrome.tabs.onActivated.addListener((activeInfo: { windowId?: number }) => {
    if (isCurrentPanelWindow(activeInfo?.windowId)) {
      syncActiveTab();
    }
  });
}

if (chrome.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((_tabId: number, changeInfo: { status?: string }, tab: ActiveTab & { active?: boolean }) => {
    if (changeInfo.status === 'complete' && tab.active && isCurrentPanelWindow(tab.windowId)) {
      syncActiveTab();
    }
  });
}

async function init() {
  await registerSidePanelInstance();
  await loadStoredData();
  await restoreViewer();
  await syncActiveTab().catch((error) => {
    // Active Tab Startup Fallback (Keep persisted Bookmarks, captures, and viewer state usable even when Chrome cannot resolve an active tab during Side Panel startup.)
    console.warn('[SidePilot] Active tab sync failed during startup:', error);
    state.activeTab = null;
    renderActiveTab();
    renderCurrentNote();
  });
  renderBookmarks();
  renderCaptures();
}

async function registerSidePanelInstance() {
  // Panel Registration Handshake (Resolve the browser window that owns this Side Panel before any tab-dependent commands run, then let the worker remember the instance-to-window route.)
  try {
    state.panelWindowId = await resolveCurrentWindowId();
    const response = await sendRuntimeMessage({
      type: 'REGISTER_SIDE_PANEL_INSTANCE',
      windowId: state.panelWindowId
    });
    if (Number.isInteger(response.windowId)) {
      state.panelWindowId = response.windowId;
    }
  } catch (error) {
    // Panel Registration Fallback (Do not block Side Panel boot when Chrome cannot resolve a concrete window; panelInstanceId routing still keeps direct worker replies usable.)
    console.warn('[SidePilot] Side Panel registration failed; continuing without window-scoped routing:', error);
    state.panelWindowId = null;
  }
}

async function resolveCurrentWindowId() {
  try {
    // Panel Window Resolution (Use the extension page's current window so GET_ACTIVE_TAB and capture commands target the window that actually contains this Side Panel.)
    const currentWindow = await chrome.windows?.getCurrent?.();
    return Number.isInteger(currentWindow?.id) ? currentWindow.id : null;
  } catch {
    return null;
  }
}

async function loadStoredData() {
  const localData = await chrome.storage.local.get({
    captures: [],
    testLocale: ''
  });

  // Startup Migration Delegation (Run all one-time legacy migrations before the persisted app state is loaded into UI memory.)
  await runSidePanelStartupMigrations({
    chromeStorageLocal: chrome.storage.local,
    legacyCaptures: localData.captures,
    publishChange: broadcastAppStateChange,
    persistBookmarks: async (bookmarks: Array<Record<string, any>>) => await persistBookmarks(bookmarks as BookmarkRecord[]),
    persistPageState,
    loadPersistedBookmarks,
    buildBookmark,
    loadPackagedBookmarkIconBlob,
    iconCache: {
      hasRecord: (key) => bookmarkIconCache.hasRecord(key),
      writeRecordWithOptions: (key, blob, sourceUrl, options) => bookmarkIconCache.writeRecordWithOptions(key, blob, sourceUrl, options),
      dataUrlToBlob,
      isSupportedBookmarkIconBlob,
      isSupportedLegacyBookmarkIconBlob
    }
  });
  const persistedState = await loadPersistedAppState();

  state.testLocale = localData.testLocale || '';
  state.localeMessages = await loadLocaleMessages(state.testLocale);
  state.bookmarks = persistedState.bookmarks;
  state.captures = persistedState.captures;
  state.viewerUrl = persistedState.pageState.viewerUrl;
  // Bookmark User-Agent Recovery (Initialize the viewer's UA mode using the matched bookmark setting if the restored URL corresponds to a bookmark.)
  if (state.viewerUrl) {
    const matchingBookmark = state.bookmarks.find(
      (b) => normalizeComparableUrl(b.url) === normalizeComparableUrl(state.viewerUrl)
    );
    if (matchingBookmark) {
      state.viewerUaMode = matchingBookmark.uaMode === 'desktop' ? 'desktop' : 'mobile';
    } else {
      state.viewerUaMode = persistedState.pageState.viewerUaMode;
    }
  } else {
    state.viewerUaMode = persistedState.pageState.viewerUaMode;
  }
  state.notesByUrl = persistedState.notesByUrl;
  await hydrateBookmarkIconObjectUrls();
  updateDocumentLocale();
  applyDocumentI18n();
  updateLocaleMenuState();
  syncViewerUrlDisplay(state.viewerUrl);
  updateViewerUaDisplay();
}

async function syncActiveTab() {
  await flushPendingNoteSave();
  const response = await sendRuntimeMessage({ type: 'GET_ACTIVE_TAB' });
  state.activeTab = normalizeActiveTab(response.tab);
  renderActiveTab();
  renderCurrentNote();
}

async function captureSelection() {
  setSyncStatus(t('capturing'));
  elements.captureButton.disabled = true;

  try {
    const response = await sendRuntimeMessage({ type: 'CAPTURE_SELECTION' });
    state.captures = mergeCaptureIntoInbox(state.captures, response.capture, 80);
    renderCaptures();
    setSyncStatus(t('selectedTextSaved'));
  } catch (error) {
    setSyncStatus(errorMessage(error));
  } finally {
    elements.captureButton.disabled = false;
  }
}

async function copyCurrentUrl() {
  const url = state.viewerUrl || state.activeTab?.url;
  if (!url) {
    setSyncStatus(t('noCopyableLink'));
    return;
  }

  try {
    await navigator.clipboard.writeText(url);
    setSyncStatus(t('linkCopied'));
  } catch {
    setSyncStatus(t('copyFailed'));
  }
}

async function saveNoteAsCapture() {
  const text = elements.pageNote.value.trim();
  if (!text) {
    setNoteStatus(t('noContent'));
    return;
  }

  const capture = buildNoteCaptureRecord({
    id: crypto.randomUUID(),
    text,
    activeTab: state.activeTab,
    fallbackTitle: t('pageNote'),
    createdAt: new Date().toISOString()
  });

  await appendCaptureRecord(capture, 80);
  state.captures = mergeCaptureIntoInbox(state.captures, capture, 80);
  const noteKey = clearCurrentNoteDraft();
  if (noteKey) {
    await deletePersistedNote(noteKey);
  }
  broadcastAppStateChange(APP_STATE_CAPTURES_CHANGED);
  elements.pageNote.value = '';
  setNoteStatus(t('savedAsItem'));
  renderCaptures();
}

function clearCurrentNoteDraft() {
  const key = getActiveNoteKey();
  if (!key) return;

  delete state.notesByUrl[key];
  return key;
}

async function deleteCapture(id: string): Promise<void> {
  await deleteCaptureRecord(id);
  state.captures = state.captures.filter((capture) => capture.id !== id);
  broadcastAppStateChange(APP_STATE_CAPTURES_CHANGED);
  renderCaptures();
}

async function openCapture(url: string): Promise<void> {
  if (!url) return;
  // Capture Web Open Command (Route stored capture URLs through the web-only worker command so captures cannot request privileged Chrome settings pages.)
  await sendRuntimeMessage({ type: 'OPEN_WEB_URL', url });
}

function saveCurrentNoteDraft() {
  // Note Save Context Capture (Bind the debounced save to the URL key and text value at input time so a later active-tab switch cannot persist the draft under the wrong page.)
  saveNote(getActiveNoteKey(), elements.pageNote.value);
}

function openBookmarkDialog() {
  // Bookmark Add Dialog Delegation (Let the dialog controller reset fields and seed the URL from current context.)
  bookmarkDialogController.openAddDialog(state.viewerUrl || state.activeTab?.url || '');
}

function openEditBookmarkDialog(bookmark: BookmarkRecord): void {
  // Bookmark Edit Dialog Delegation (Let the dialog controller project selected Bookmark fields into the form.)
  bookmarkDialogController.openEditDialog(bookmark);
}

function closeBookmarkDialog() {
  // Bookmark Dialog Close Delegation (Let the dialog controller clear edit state before closing.)
  bookmarkDialogController.close();
}

function handleBookmarkFormDragEnter(event: DragEvent) {
  // Bookmark Form Drag Enter Delegation (Delegate drag enter events to the dialog controller.)
  bookmarkDialogController.handleDragEnter(event);
}

function handleBookmarkFormDragOver(event: DragEvent) {
  // Bookmark Form Drag Over Delegation (Delegate drag over events to the dialog controller.)
  bookmarkDialogController.handleDragOver(event);
}

function handleBookmarkFormDragLeave(event: DragEvent) {
  // Bookmark Form Drag Leave Delegation (Delegate drag leave events to the dialog controller.)
  bookmarkDialogController.handleDragLeave(event);
}

function handleBookmarkFormDrop(event: DragEvent) {
  // Bookmark Form Drop Delegation (Delegate drop events to the dialog controller.)
  bookmarkDialogController.handleDrop(event);
}

function getSelectedBookmarkOpenMode() {
  // Bookmark Open Mode Read Delegation (Let the dialog controller normalize the selected radio value.)
  return bookmarkDialogController.getSelectedOpenMode();
}

function getSelectedBookmarkUaMode() {
  // Bookmark UA Mode Read Delegation (Let the dialog controller read the selected User-Agent mode.)
  return bookmarkDialogController.getSelectedUaMode();
}

async function addBookmark(event: SubmitEvent): Promise<void> {
  event.preventDefault();

  const editingBookmark = state.editingBookmarkId
    ? state.bookmarks.find((bookmark) => bookmark.id === state.editingBookmarkId)
    : null;
  const name = elements.bookmarkNameInput.value.trim();
  const openMode = getSelectedBookmarkOpenMode();
  const validation = validateWebUrl(elements.bookmarkUrlInput.value);
  if (!validation.ok) {
    setBookmarkFormMessage(validation.reason, 'error');
    return;
  }

  elements.confirmBookmarkButton.disabled = true;
  setBookmarkFormMessage(editingBookmark ? t('savingBookmarkEdit') : (name ? t('addingBookmark') : t('fetchingBookmarkMeta')));

  try {
    if (openMode === NAVIGATION_POLICY_MODE_NO_SW_RELOAD) {
      await requireServiceWorkerRecoveryPermissions();
    }

    const bookmark = await buildBookmark({
      name,
      url: validation.url,
      openMode,
      uaMode: getSelectedBookmarkUaMode()
    });
    if (editingBookmark) {
      await updateBookmark(editingBookmark.id, bookmark);
    } else {
      await saveBookmark(bookmark);
    }
    closeBookmarkDialog();
    setSyncStatus(editingBookmark ? t('bookmarkUpdated') : t('bookmarkAdded'));
    // Immediate rule apply: a saved or edited bookmark may change the current viewer's openMode, so reapply against the freshly persisted bookmark.
    await reapplyNavigationPolicyForCurrentViewer({ affectedRecord: bookmark });
  } catch (error) {
    setBookmarkFormMessage(errorMessage(error), 'error');
  } finally {
    elements.confirmBookmarkButton.disabled = false;
  }
}

async function buildBookmark({ name = '', url, openMode, uaMode }: BookmarkBuildInput): Promise<BookmarkRecord> {
  let meta: Partial<BookmarkRecord> = await fetchBookmarkMeta(url).catch((error: unknown) => {
    if (!name) {
      throw error;
    }

    return {};
  });

  if (name && !meta.faviconUrl) {
    meta = {
      ...meta,
      faviconUrl: buildFallbackFaviconUrl(url)
    };
  }

  return buildBookmarkRecord({
    id: crypto.randomUUID(),
    name,
    url,
    openMode,
    uaMode,
    meta,
    createdAt: new Date().toISOString()
  });
}

async function fetchBookmarkMeta(url: string): Promise<Partial<BookmarkRecord>> {
  try {
    const response = await sendRuntimeMessage({
      type: 'FETCH_BOOKMARK_META',
      url
    });
    return normalizeBookmarkMeta(response.meta);
  } catch (error) {
    throw new Error(t('autoFetchFailed', errorMessage(error)));
  }
}

async function saveBookmark(bookmark: BookmarkRecord): Promise<void> {
  // Bookmark Save Projection Delegation (Let the record helper own URL de-duplication and identity preservation before this adapter persists and renders.)
  const result = applySavedBookmark(state.bookmarks, bookmark);
  state.bookmarks = result.bookmarks;
  await persistBookmarks(state.bookmarks);
  renderBookmarks();
  cacheBookmarkIcon(result.savedBookmark);
}

async function updateBookmark(id: string, bookmark: BookmarkRecord): Promise<void> {
  // Bookmark Update Projection Delegation (Keep edit merge semantics outside DOM form handling while this adapter owns persistence side effects.)
  const result = applyUpdatedBookmark(state.bookmarks, id, bookmark);
  if (!result) {
    await saveBookmark(bookmark);
    return;
  }

  state.bookmarks = result.bookmarks;
  if (getBookmarkIconCacheKey(result.previousBookmark) !== getBookmarkIconCacheKey(result.savedBookmark)) {
    await removeBookmarkIconCache(result.previousBookmark);
  }
  await persistBookmarks(state.bookmarks);
  renderBookmarks();
  cacheBookmarkIcon(result.savedBookmark);
}

async function deleteBookmark(id: string): Promise<void> {
  // Bookmark Remove Projection Delegation (Keep rail filtering paired with the removed record used for icon-cache cleanup.)
  const result = removeBookmarkById(state.bookmarks, id);
  state.bookmarks = result.bookmarks;
  if (result.removedBookmark) {
    await removeBookmarkIconCache(result.removedBookmark);
  }
  await persistBookmarks(state.bookmarks);
  renderBookmarks();
}

async function openBookmark(bookmark: BookmarkRecord): Promise<void> {
  setSyncStatus(t('openingBookmark'));

  try {
    if (normalizeBookmarkOpenMode(bookmark.openMode) === NAVIGATION_POLICY_MODE_NO_SW_RELOAD) {
      await requireServiceWorkerRecoveryPermissions();
    }

    // Bookmark User-Agent Apply (Set the active viewer's UA mode state to match the opened bookmark's uaMode configuration.)
    state.viewerUaMode = bookmark.uaMode === 'desktop' ? 'desktop' : 'mobile';

    await openUrlInSidePanel(bookmark.url);
    await persistBookmarkLastOpened(bookmark.id);
    setSyncStatus(t('bookmarkOpened'));
  } catch (error) {
    setSyncStatus(errorMessage(error));
    setDropMessage(errorMessage(error), 'error');
  }
}

async function persistBookmarkLastOpened(bookmarkId: string): Promise<void> {
  // Bookmark Recency Persistence (Stamp successful opens only, preserving manual order while letting the dock project a recent-first view.)
  const result = touchBookmarkLastOpened(state.bookmarks, bookmarkId);
  if (!result) return;

  state.bookmarks = result.bookmarks;
  await persistBookmarks(state.bookmarks);
  renderBookmarks();
}

async function diagnoseCurrentPage() {
  if (!state.viewerUrl) {
    setSyncStatus(t('noOpenPage'));
    return;
  }

  await ensureDiagnosticPermissions();
  openDiagnosisDialog(t('diagnosingCurrentPage'));

  try {
    const response = await sendRuntimeMessage({ type: 'DIAGNOSE_SIDE_PANEL_URL', url: state.viewerUrl });
    elements.diagnosisOutput.textContent = formatDiagnosis(response.diagnosis);
    setSyncStatus(t('diagnosisComplete'));
  } catch (error) {
    elements.diagnosisOutput.textContent = t('diagnosisFailedWithMessage', errorMessage(error));
    setSyncStatus(t('diagnosisFailed'));
  }
}

function openDiagnosisDialog(text: string): void {
  elements.diagnosisOutput.textContent = text;
  if (!elements.diagnosisDialog.open) {
    elements.diagnosisDialog.showModal();
  }
}

function closeDiagnosisDialog() {
  elements.diagnosisDialog.close();
}

function toggleSettingsMenu(event: MouseEvent): void {
  // Settings Menu Controller Delegation (Keep event binding names stable while the controller owns menu visibility and focus behavior.)
  settingsMenuController.toggle(event);
}

function closeSettingsMenu(options: { restoreFocus?: boolean } = {}): void {
  // Settings Menu Close Delegation (Keep document and bookmark-menu callers independent from the controller implementation details.)
  settingsMenuController.close(options);
}

async function ensureDiagnosticPermissions() {
  // Diagnostic Permission Handshake (Ask for optional observability permissions only from the explicit Diagnose action, so the browser prompt is tied to user intent and not to startup.)
  const granted = await ensureOptionalPermissions(DIAGNOSTIC_OPTIONAL_PERMISSIONS);
  if (granted) {
    await sendRuntimeMessage({ type: 'REFRESH_DIAGNOSTIC_OBSERVERS' }).catch(() => {});
  }
  return granted;
}

async function requireServiceWorkerRecoveryPermissions() {
  // No-SW Recovery Permission Gate (Require browsingData only when a No SW reload path is actually chosen, keeping ordinary side-panel browsing outside the sensitive cleanup permission.)
  const granted = await ensureOptionalPermissions(SERVICE_WORKER_RECOVERY_OPTIONAL_PERMISSIONS);
  if (!granted) {
    throw new Error(t('serviceWorkerRecoveryPermissionDenied'));
  }
}

async function ensureOptionalPermissions(permissions: readonly string[]): Promise<boolean> {
  // Optional Permission Delegation (Let the permissions helper own contains/request ordering and failure normalization.)
  return await requestOptionalPermissions(chrome.permissions, permissions);
}

async function runSettingsMenuAction(action: () => void | Promise<void>): Promise<void> {
  // Settings Menu Action Delegation (Let the controller close menu chrome before running async viewer and diagnostics commands.)
  await settingsMenuController.runAction(action);
}

function openLanguageSubmenu(event: MouseEvent): void {
  // Language Submenu Delegation (Keep locale loading in this adapter while menu panel switching and focus stay in the controller.)
  settingsMenuController.openLanguageSubmenu(event);
}

function showSettingsRootPanel(event?: MouseEvent): void {
  // Settings Root Panel Delegation (Expose the existing helper for back-button and close flows while panel state is controller-owned.)
  settingsMenuController.showRootPanel(event);
}

function handleSettingsMenuKeyDown(event: KeyboardEvent): void {
  // Settings Menu Keyboard Delegation (Route ARIA menu key handling through the controller so focus behavior has one owner.)
  settingsMenuController.handleKeyDown(event);
}

async function handleLocaleMenuClick(event: MouseEvent): Promise<void> {
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest<HTMLElement>('.locale-menu-item');
  if (!button || !elements.localeMenu.contains(button)) return;

  await setTestLocale(button.dataset.locale || '');
  closeSettingsMenu();
}

async function setTestLocale(locale: string): Promise<void> {
  // Locale Selection Delegation (Let the locale controller persist overrides and rerender all localized surfaces.)
  await localeController.setTestLocale(locale);
}

async function loadLocaleMessages(locale: string): Promise<LocaleMessages | null> {
  // Locale Message Load Delegation (Keep extension locale fetch behavior in the locale controller.)
  return await localeController.loadLocaleMessages(locale);
}

function updateLocaleMenuState() {
  for (const button of elements.localeMenu.querySelectorAll<HTMLElement>('.locale-menu-item')) {
    const selected = (button.dataset.locale || '') === state.testLocale;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-checked', selected ? 'true' : 'false');
  }
}

function updateSettingsMenuState() {
  // Settings Menu State Delegation (Let the controller own viewer-dependent command availability and UA toggle label updates.)
  settingsMenuController.updateState();
}

async function toggleViewerUaMode() {
  // Viewer UA Toggle Delegation (Let the viewer controller persist UA mode and reload the active page as one state transition.)
  await viewerController.toggleViewerUaMode();
}

function updateViewerUaDisplay() {
  // Viewer UA Display Delegation (Keep viewer chrome projection in the controller that owns viewer state transitions.)
  viewerController.updateViewerUaDisplay();
}

function syncViewerUrlDisplay(url: string): void {
  // Viewer URL Display Delegation (Keep toolbar URL projection in the viewer controller.)
  viewerController.syncViewerUrlDisplay(url);
}

function formatDiagnosis(diagnosis: Record<string, unknown>): string {
  // Diagnosis Formatter Delegation (Keep diagnosis dialog rendering localized while report assembly lives in a dedicated formatter.)
  return formatDiagnosisReport(diagnosis, t);
}

function getDiagnosisSuggestion(diagnosis: Record<string, unknown>): string {
  // Diagnosis Suggestion Delegation (Expose the existing helper while recovery-hint selection lives in the formatter module.)
  return getDiagnosisSuggestionText(diagnosis, t);
}

function handleDropZoneDragEnter(event: DragEvent): void {
  // Drop Zone Enter Delegation (Let the link-drop controller own hover state and validation copy.)
  linkDropController.handleDropZoneDragEnter(event);
}

function handleDropZoneDragOver(event: DragEvent): void {
  // Drop Zone Over Delegation (Let the link-drop controller suppress browser navigation and set copy dropEffect.)
  linkDropController.handleDropZoneDragOver(event);
}

function handleDropZoneDragLeave(event: DragEvent): void {
  // Drop Zone Leave Delegation (Let the link-drop controller restore the correct idle or replace-current copy.)
  linkDropController.handleDropZoneDragLeave(event);
}

async function handleLinkDrop(event: DragEvent): Promise<void> {
  // Link Drop Delegation (Let the link-drop controller clear hover state and pass validation status options.)
  await linkDropController.handleLinkDrop(event);
}

async function openDroppedLink(dataTransfer: DataTransfer | null | undefined, options: { invalidStatus?: string } = {}): Promise<void> {
  const candidate = extractDroppedUrl(dataTransfer);
  const validation = validateWebUrl(candidate);
  if (!validation.ok) {
    setViewerStatus(options.invalidStatus || t('invalidLink'));
    setDropMessage(validation.reason, 'error');
    return;
  }

  try {
    await openUrlInSidePanel(validation.url);
  } catch (error) {
    setViewerStatus(t('openFailed'));
    setDropMessage(errorMessage(error), 'error');
  }
}

function preventPageDropNavigation(event: DragEvent): void {
  // Page Drop Guard Delegation (Let the link-drop controller block accidental navigation outside intentional drop surfaces.)
  linkDropController.preventPageDropNavigation(event);
}

function isLinkDropTarget(target: unknown): boolean {
  // Link Drop Target Delegation (Expose the existing helper name while target classification lives in the controller.)
  return linkDropController.isLinkDropTarget(target);
}

async function openUrlInSidePanel(url: string, options: Record<string, unknown> = {}): Promise<void> {
  // Viewer Open Delegation (Keep event handlers calling the legacy helper name while the controller owns navigation token and iframe state.)
  await viewerController.openUrlInSidePanel(url, options);
}

async function handleEmbeddedFrameNavigation(url: string): Promise<void> {
  // Embedded Navigation Delegation (Keep worker iframe navigation reports routed through the viewer controller.)
  await viewerController.handleEmbeddedFrameNavigation(url);
}

async function handleEmbeddedFrameLocationChange(url: string): Promise<void> {
  // Embedded Location Delegation (Let the viewer controller decide whether iframe-reported redirects stay embedded or hand off externally.)
  await viewerController.handleEmbeddedFrameLocationChange(url);
}

async function restoreViewer() {
  // Viewer Restore Delegation (Let the viewer controller reapply persisted page state against fresh Bookmark policy.)
  await viewerController.restoreViewer();
}

async function closeCurrentPage() {
  // Current Page Close Delegation (Let the viewer controller choose between clearing the viewer or closing the Side Panel.)
  await viewerController.closeCurrentPage();
}

async function reloadViewer() {
  // Viewer Reload Delegation (Let the viewer controller rerun the current URL through the open pipeline.)
  await viewerController.reloadViewer();
}

async function openViewerInTab() {
  // Viewer Main-Tab Delegation (Keep legacy menu behavior explicit by closing the panel only for callers that request it.)
  await viewerController.openViewerInTab({ closeSidePanelOnSuccess: true });
}

/**
 * Opens the current viewer URL from settings while keeping the Side Panel open
 * so the command behaves like a handoff instead of a panel-close shortcut.
 */
async function openViewerInMainWindowFromSettings() {
  await viewerController.openViewerInTab({ closeSidePanelOnSuccess: false });
}

async function openShortcutsPage() {
  try {
    // Open Shortcuts Page Command (Use a dedicated worker command with no URL parameter so Chrome settings navigation stays separate from web navigation.)
    await sendRuntimeMessage({ type: 'OPEN_EXTENSION_SHORTCUTS_PAGE' });
  } catch (error) {
    setSyncStatus(errorMessage(error));
  }
}

function extractDroppedUrl(dataTransfer: DataTransfer | null | undefined): string {
  // Drop URL Extraction Delegation (Keep viewer drop handlers independent from URI-list, HTML, and plain-text parsing details.)
  return extractDroppedUrlFromDataTransfer(dataTransfer);
}

function handleViewerLoad() {
  // Viewer Load Delegation (Let the viewer controller clear the pending long-load warning timer.)
  viewerController.handleViewerLoad();
}

function validateWebUrl(value: unknown): WebUrlValidation {
  // Localized URL Validation Adapter (Keep Side Panel error copy localized while delegating URL parsing and scheme rules to the shared Navigation Policy module.)
  const result = validateNavigationWebUrl(value, {
    empty: t('validationNoLink'),
    tooLong: t('validationLinkTooLong'),
    invalid: t('validationBadFormat'),
    protocol: t('validationHttpOnly'),
    hostname: t('validationNoHostname'),
    credentials: t('validationNoCredentials')
  });
  return result.ok
    ? { ok: true, url: result.url, reason: '' }
    : { ok: false, url: '', reason: result.reason };
}

function updateDocumentLocale() {
  // Document Locale Delegation (Let the locale controller own html lang projection.)
  localeController.updateDocumentLocale();
}

function getCurrentLocaleTag() {
  // Current Locale Delegation (Keep test-locale and browser-locale fallback in the locale controller.)
  return localeController.getCurrentLocaleTag();
}

function renderActiveTab() {
  updateSettingsMenuState();
}

function renderCurrentNote() {
  const key = getActiveNoteKey();
  elements.pageNote.value = key ? state.notesByUrl[key] || '' : '';
  setNoteStatus(t('autoSave'));
}

function renderBookmarks() {
  elements.bookmarkRailList.replaceChildren();
  elements.allBookmarksMenuList.replaceChildren();
  elements.allBookmarksMenuButton.disabled = !state.bookmarks.length;

  if (!state.bookmarks.length) {
    closeAllBookmarksMenu();
    return;
  }

  const railFragment = document.createDocumentFragment();
  for (const bookmark of sortBookmarksByRecent(state.bookmarks)) {
    railFragment.append(renderBookmarkRailItem(bookmark));
  }
  elements.bookmarkRailList.append(railFragment);
  renderAllBookmarksMenuItems();
  warmBookmarkIconCache();
}

function renderBookmarkRailItem(bookmark: BookmarkRecord): HTMLButtonElement {
  const button = document.createElement('button');
  const isActive = normalizeComparableUrl(bookmark.url) === normalizeComparableUrl(state.viewerUrl);
  button.className = 'bookmark-rail-item';
  button.type = 'button';
  button.title = `${bookmark.title}\n${bookmark.url}`;
  button.draggable = true;
  button.dataset.bookmarkId = bookmark.id;
  button.setAttribute('aria-label', t('ariaOpenBookmark', bookmark.title));
  button.setAttribute('aria-current', isActive ? 'page' : 'false');

  const icon = document.createElement('img');
  icon.className = 'bookmark-rail-icon';
  icon.alt = '';

  const fallback = document.createElement('span');
  fallback.className = 'bookmark-rail-fallback';
  fallback.textContent = getBookmarkInitial(bookmark.title);

  const iconUrl = getBookmarkIconSrc(bookmark);
  if (iconUrl) {
    icon.src = iconUrl;
    fallback.hidden = true;
  } else {
    icon.hidden = true;
  }

  icon.addEventListener('error', () => {
    icon.hidden = true;
    fallback.hidden = false;
  });
  button.addEventListener('click', () => openBookmark(bookmark));
  button.addEventListener('contextmenu', (event) => openBookmarkMenu(event, bookmark.id));
  button.addEventListener('keydown', (event) => handleBookmarkRailItemKeyDown(event, bookmark.id));
  button.addEventListener('dragstart', (event) => handleBookmarkRailDragStart(event, bookmark.id));
  button.addEventListener('dragend', handleBookmarkRailDragEnd);

  button.append(icon, fallback);
  return button;
}

function renderAllBookmarksMenuItems(): void {
  // All Bookmarks Menu Render (Use the stored array order so the dropdown remains the complete manually curated list while the dock is recent-first.)
  elements.allBookmarksMenuList.replaceChildren();
  const menuFragment = document.createDocumentFragment();
  for (const bookmark of state.bookmarks) {
    menuFragment.append(renderAllBookmarksMenuItem(bookmark));
  }
  elements.allBookmarksMenuList.append(menuFragment);
}

function renderAllBookmarksMenuItem(bookmark: BookmarkRecord): HTMLButtonElement {
  const button = document.createElement('button');
  const isActive = normalizeComparableUrl(bookmark.url) === normalizeComparableUrl(state.viewerUrl);
  button.className = 'all-bookmarks-menu-item';
  button.type = 'button';
  button.dataset.bookmarkId = bookmark.id;
  button.setAttribute('role', 'menuitem');
  button.setAttribute('aria-label', t('ariaOpenBookmark', bookmark.title));
  button.setAttribute('aria-current', isActive ? 'page' : 'false');
  button.title = `${bookmark.title}\n${bookmark.url}`;

  const icon = document.createElement('img');
  icon.className = 'all-bookmarks-menu-icon';
  icon.alt = '';

  const fallback = document.createElement('span');
  fallback.className = 'all-bookmarks-menu-fallback';
  fallback.textContent = getBookmarkInitial(bookmark.title);

  const title = document.createElement('span');
  title.className = 'all-bookmarks-menu-title';
  title.textContent = bookmark.title || bookmark.url;

  const iconUrl = getBookmarkIconSrc(bookmark);
  if (iconUrl) {
    icon.src = iconUrl;
    fallback.hidden = true;
  } else {
    icon.hidden = true;
  }

  icon.addEventListener('error', () => {
    icon.hidden = true;
    fallback.hidden = false;
  });

  button.append(icon, fallback, title);
  return button;
}

function getBookmarkIconSrc(bookmark: BookmarkRecord | null | undefined): string {
  if (!bookmark) return '';

  // Icon source priority: Prefer the session object URL restored from IndexedDB, then fall back to the remote favicon URL while the blob cache is warming.
  return getCachedBookmarkIcon(bookmark) || bookmark.faviconUrl || '';
}

function getCachedBookmarkIcon(bookmark: BookmarkRecord): string {
  // Bookmark Icon Cache Delegation (Keep render helpers asking for a cached icon while the cache adapter owns object URL storage details.)
  return bookmarkIconCache.getCachedIcon(bookmark);
}

async function removeBookmarkIconCache(bookmark: BookmarkRecord): Promise<void> {
  // Bookmark Icon Remove Delegation (Let the icon cache adapter clear repository state, object URLs, dedupe guards, and cross-panel invalidation.)
  await bookmarkIconCache.removeCache(bookmark);
}

function warmBookmarkIconCache() {
  // Bookmark Icon Warmup Delegation (Keep the render lifecycle triggering icon warmup without owning fetch batching rules.)
  bookmarkIconCache.warm();
}

async function cacheBookmarkIcon(bookmark: BookmarkRecord): Promise<void> {
  // Bookmark Icon Cache Delegation (Let the cache adapter own favicon reads, fetch failures, and session-level retry guards.)
  await bookmarkIconCache.cache(bookmark);
}

async function hydrateBookmarkIconObjectUrls() {
  // Bookmark Icon Hydration Delegation (Reload active favicon object URLs through the cache adapter after persisted Bookmark state changes.)
  await bookmarkIconCache.hydrateObjectUrls();
}

async function writeBookmarkIconRecordWithOptions(key: string, blob: Blob, sourceUrl: string, options: { broadcast?: boolean } = {}): Promise<void> {
  // Bookmark Icon Migration Write Delegation (Allow legacy migration to suppress broadcast while the cache adapter owns record normalization.)
  await bookmarkIconCache.writeRecordWithOptions(key, blob, sourceUrl, options);
}

async function loadPackagedBookmarkIconBlob(iconName: string): Promise<Blob | null> {
  // Packaged Bookmark Icon Blob Load (Resolve extension-owned preset icons by filename stem so replacing png/ico/svg files does not require code changes.)
  const fileName = await findPackagedBookmarkIconFileName(iconName);
  if (!fileName) return null;

  try {
    const response = await fetch(chrome.runtime.getURL(`${BOOKMARK_ICON_ASSET_DIR}/${fileName}`));
    if (!response.ok) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

async function findPackagedBookmarkIconFileName(iconName: string): Promise<string> {
  // Packaged Bookmark Icon Name Match (Match default Bookmark icon names against the generated asset index case-insensitively while preserving the actual filename Chrome must fetch.)
  const normalizedIconName = normalizePackagedBookmarkIconName(iconName);
  if (!normalizedIconName) return '';

  const fileNames = await loadPackagedBookmarkIconFileNames();
  return fileNames.find((fileName) => normalizePackagedBookmarkIconName(getPackagedBookmarkIconStem(fileName)) === normalizedIconName) || '';
}

async function loadPackagedBookmarkIconFileNames(): Promise<string[]> {
  // Packaged Bookmark Icon Index Load (Cache the generated filename list because startup may seed several default icon blobs in one pass.)
  if (!packagedBookmarkIconFileNamesPromise) {
    packagedBookmarkIconFileNamesPromise = fetch(chrome.runtime.getURL(BOOKMARK_ICON_ASSET_INDEX_PATH))
      .then(async (response) => response.ok ? await response.json() as BookmarkIconAssetIndex : {})
      .then((index) => (Array.isArray(index.files) ? index.files : []).filter(isSupportedPackagedBookmarkIconFileName))
      .catch(() => []);
  }

  return await packagedBookmarkIconFileNamesPromise;
}

function isSupportedPackagedBookmarkIconFileName(fileName: string): boolean {
  // Packaged Bookmark Icon File Guard (Trust only simple image filenames from the generated index before building an extension asset URL.)
  return /^[^/\\]+\.[a-z0-9]+$/i.test(fileName)
    && SUPPORTED_BOOKMARK_ICON_ASSET_EXTENSIONS.has(fileName.split('.').pop()?.toLowerCase() || '');
}

function getPackagedBookmarkIconStem(fileName: string): string {
  // Packaged Bookmark Icon Stem (Compare icons by basename so users can swap file formats without changing default Bookmark metadata.)
  return String(fileName || '').replace(/\.[^.]+$/, '');
}

function normalizePackagedBookmarkIconName(value: string): string {
  // Packaged Bookmark Icon Name Normalization (Keep default icon matching stable across filename casing differences.)
  return String(value || '').trim().toLowerCase();
}

function refreshBookmarkIconUi() {
  renderBookmarks();
}

function handleBookmarkRailDragStart(event: DragEvent, bookmarkId: string): void {
  // Bookmark Rail Drag Controller Delegation (Keep event binding names stable while drag state and native dataTransfer setup live in the controller.)
  bookmarkRailDragController.handleDragStart(event, bookmarkId);
}

function handleBookmarkRailDragEnd() {
  // Bookmark Rail Drag End Delegation (Let the controller clear transient rail styling and active drag state.)
  bookmarkRailDragController.handleDragEnd();
}

function handleBookmarkRailDragOver(event: DragEvent): void {
  // Bookmark Rail Drag Over Delegation (Let the controller classify valid targets and apply before/after styling.)
  bookmarkRailDragController.handleDragOver(event);
}

function handleBookmarkRailDragLeave(event: DragEvent): void {
  // Bookmark Rail Drag Leave Delegation (Let the controller distinguish child transitions from leaving the full rail.)
  bookmarkRailDragController.handleDragLeave(event);
}

async function handleBookmarkRailDrop(event: DragEvent): Promise<void> {
  // Bookmark Rail Drop Delegation (Let the controller resolve target ids, drop position, and duplicate/no-op guards before calling reorderBookmark.)
  await bookmarkRailDragController.handleDrop(event);
}

async function reorderBookmark(draggedBookmarkId: string, targetBookmarkId: string, position: BookmarkDropPosition): Promise<void> {
  // Bookmark Rail Reorder Delegation (Let the pure order helper own index math while this adapter persists and renders the accepted result.)
  const nextBookmarks = reorderBookmarkRailItems(state.bookmarks, draggedBookmarkId, targetBookmarkId, position);
  if (!nextBookmarks) return;

  state.bookmarks = nextBookmarks;
  await persistBookmarks(state.bookmarks);
  renderBookmarks();
}

function handleBookmarkRailItemKeyDown(event: KeyboardEvent, bookmarkId: string): void {
  const opensBookmarkMenu = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
  if (!opensBookmarkMenu) return;

  event.preventDefault();
  event.stopPropagation();
  if (event.currentTarget instanceof HTMLElement) {
    openBookmarkMenuForElement(event.currentTarget, bookmarkId);
  }
}

function openBookmarkMenuForElement(anchor: HTMLElement, bookmarkId: string): void {
  // Bookmark Menu Controller Delegation (Keep keyboard context-menu entry points stable while placement and focus belong to the controller.)
  bookmarkMenuController.openForElement(anchor, bookmarkId);
}

function openBookmarkMenu(event: MouseEvent, bookmarkId: string): void {
  // Bookmark Menu Pointer Delegation (Let the controller suppress the browser menu and place the edit/delete menu.)
  bookmarkMenuController.openFromPointerEvent(event, bookmarkId);
}

function toggleAllBookmarksMenu(event: MouseEvent): void {
  event.stopPropagation();
  cancelAllBookmarksMenuHoverClose();
  if (elements.allBookmarksMenu.hidden) {
    openAllBookmarksMenu({ focusFirstItem: true });
  } else {
    closeAllBookmarksMenu({ restoreFocus: true });
  }
}

function openAllBookmarksMenuFromHover(): void {
  // All Bookmarks Hover Open (Mouse users can reveal the complete Bookmark list immediately without spending a click on the overflow control.)
  cancelAllBookmarksMenuHoverClose();
  if (!elements.allBookmarksMenu.hidden) return;
  openAllBookmarksMenu();
}

function openAllBookmarksMenu(options: { focusFirstItem?: boolean } = {}): void {
  // All Bookmarks Menu Open (Reveal the full manual-order list without turning the bottom dock into a long text strip.)
  if (!state.bookmarks.length) return;

  bookmarkMenuController.close();
  closeSettingsMenu();
  renderAllBookmarksMenuItems();
  elements.allBookmarksMenu.hidden = false;
  elements.allBookmarksMenuButton.classList.add('is-open');
  elements.allBookmarksMenuButton.setAttribute('aria-expanded', 'true');
  syncViewerMenuDismissLayer();
  if (options.focusFirstItem) {
    focusAllBookmarksMenuFirstItem();
  }
}

function closeAllBookmarksMenu(options: { restoreFocus?: boolean } = {}): void {
  // All Bookmarks Menu Close (Clear the overlay state and return focus only when the caller explicitly asks for it.)
  cancelAllBookmarksMenuHoverClose();
  elements.allBookmarksMenu.hidden = true;
  elements.allBookmarksMenuButton.classList.remove('is-open');
  elements.allBookmarksMenuButton.setAttribute('aria-expanded', 'false');
  syncViewerMenuDismissLayer();
  if (options.restoreFocus) {
    elements.allBookmarksMenuButton.focus();
  }
}

function handleAllBookmarksMenuHoverLeave(event: MouseEvent): void {
  // All Bookmarks Hover Leave (Delay collapse just long enough to let the pointer cross the gap between the trigger and the dropdown without flicker.)
  if (!isAllBookmarksHoverBoundary(event.relatedTarget)) {
    scheduleAllBookmarksMenuHoverClose();
  }
}

function scheduleAllBookmarksMenuHoverClose(): void {
  if (elements.allBookmarksMenu.hidden) return;

  cancelAllBookmarksMenuHoverClose();
  allBookmarksMenuHoverCloseTimer = window.setTimeout(() => {
    allBookmarksMenuHoverCloseTimer = null;
    if (!elements.allBookmarksMenu.hidden) {
      closeAllBookmarksMenu();
    }
  }, ALL_BOOKMARKS_HOVER_CLOSE_DELAY_MS);
}

function cancelAllBookmarksMenuHoverClose(): void {
  if (allBookmarksMenuHoverCloseTimer === null) return;

  window.clearTimeout(allBookmarksMenuHoverCloseTimer);
  allBookmarksMenuHoverCloseTimer = null;
}

function isAllBookmarksHoverBoundary(relatedTarget: EventTarget | null): boolean {
  if (!(relatedTarget instanceof Node)) return false;
  return elements.allBookmarksMenuButton.contains(relatedTarget) || elements.allBookmarksMenu.contains(relatedTarget);
}

function focusAllBookmarksMenuFirstItem(): void {
  requestAnimationFrame(() => {
    elements.allBookmarksMenuList.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  });
}

function handleAllBookmarksMenuClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest<HTMLButtonElement>('.all-bookmarks-menu-item');
  if (!button || !elements.allBookmarksMenu.contains(button)) return;

  const bookmarkId = button.dataset.bookmarkId || '';
  const bookmark = state.bookmarks.find((item) => item.id === bookmarkId);
  if (!bookmark) return;

  closeAllBookmarksMenu();
  void openBookmark(bookmark);
}

function handleAllBookmarksMenuKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;

  event.preventDefault();
  event.stopPropagation();
  closeAllBookmarksMenu({ restoreFocus: true });
}

async function deleteBookmarkFromMenu() {
  const bookmarkId = bookmarkMenuController.getBookmarkId();
  closeBookmarkMenu();

  if (!bookmarkId) return;
  await deleteBookmark(bookmarkId);
}

function editBookmarkFromMenu() {
  const bookmarkId = bookmarkMenuController.getBookmarkId();
  closeBookmarkMenu();

  const bookmark = state.bookmarks.find((item) => item.id === bookmarkId);
  if (!bookmark) return;
  openEditBookmarkDialog(bookmark);
}

function closeBookmarkMenu() {
  // Bookmark Menu Close Delegation (Keep global dismissal and command handlers independent from menu dataset and visibility details.)
  bookmarkMenuController.close();
  closeAllBookmarksMenu();
}

function closeOpenMenusFromViewer(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();

  // Embedded page outside-click handling: The transparent viewer layer receives clicks that would otherwise stay inside the iframe, then removes itself after closing every open menu.
  closeBookmarkMenu();
  closeAllBookmarksMenu();
  closeSettingsMenu();
}

function syncViewerMenuDismissLayer() {
  const hasOpenMenu = !elements.bookmarkMenu.hidden
    || !elements.allBookmarksMenu.hidden
    || !elements.settingsMenu.hidden;

  // Dismiss layer visibility: Keep normal iframe interaction untouched unless a menu is currently open and a viewer page is visible.
  elements.viewerMenuDismissLayer.hidden = !hasOpenMenu || elements.viewerFrameWrap.hidden;
}

/**
 * Routes side-panel shell keyboard commands before regular global shortcuts so
 * hardware Back/Forward keys still control the active embedded page when focus
 * is on the rail, menus, dialogs, or other extension-owned chrome.
 */
function handleGlobalKeyDown(event: KeyboardEvent): void {
  if (handleViewerHistoryKeyDown(event)) return;

  if (event.key === 'Escape') {
    if (!elements.allBookmarksMenu.hidden) {
      closeAllBookmarksMenu({ restoreFocus: true });
      return;
    }
    // Global Menu Escape Fallback (Return focus to the settings rail button only when Escape is closing an open settings menu from outside the menu subtree.) Bookmark menu dismissal keeps focus wherever the user was already working.
    const shouldRestoreSettingsFocus = !elements.settingsMenu.hidden;
    closeBookmarkMenu();
    closeSettingsMenu({ restoreFocus: shouldRestoreSettingsFocus });
  }
}

/**
 * Handles shell-level mouse side buttons at mousedown time so Chrome does not
 * navigate the extension document instead of the iframe session history.
 */
function handleGlobalMouseDown(event: MouseEvent): void {
  const direction = getViewerHistoryMouseButtonDirection(event);
  if (!direction || !isViewerHistoryShortcutAvailable()) return;

  event.preventDefault();
  event.stopPropagation();
  viewerController.traverseViewerHistory(direction);
}

/**
 * Cancels mouseup and auxclick follow-up events for Back/Forward mouse buttons
 * after mousedown has already dispatched the viewer history command.
 */
function preventGlobalHistoryMouseButtonDefault(event: MouseEvent): void {
  const direction = getViewerHistoryMouseButtonDirection(event);
  if (!direction || !isViewerHistoryShortcutAvailable()) return;

  event.preventDefault();
  event.stopPropagation();
}

/**
 * Converts side-panel document keyboard events into viewer history commands and
 * leaves unrelated shortcuts untouched for menus, inputs, and browser defaults.
 */
function handleViewerHistoryKeyDown(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat) return false;

  const direction = getViewerHistoryKeyboardDirection(event);
  if (!direction || !isViewerHistoryShortcutAvailable()) return false;

  event.preventDefault();
  event.stopPropagation();
  viewerController.traverseViewerHistory(direction);
  return true;
}

/**
 * Normalizes dedicated browser keys and Alt+Arrow browser shortcuts into the
 * same history direction used by the viewer controller.
 */
function getViewerHistoryKeyboardDirection(event: KeyboardEvent): ViewerHistoryDirection | null {
  if (event.key === 'BrowserBack' || event.code === 'BrowserBack') return 'back';
  if (event.key === 'BrowserForward' || event.code === 'BrowserForward') return 'forward';
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === 'ArrowLeft') return 'back';
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === 'ArrowRight') return 'forward';
  return null;
}

/**
 * Normalizes extended mouse buttons without exposing raw hardware button values
 * outside the side-panel input adapter.
 */
function getViewerHistoryMouseButtonDirection(event: MouseEvent): ViewerHistoryDirection | null {
  if (event.button === 3) return 'back';
  if (event.button === 4) return 'forward';
  return null;
}

/**
 * Limits history shortcut handling to an active viewer so Back/Forward input is
 * ignored while the side panel is showing only its bookmark and capture surface.
 */
function isViewerHistoryShortcutAvailable(): boolean {
  return Boolean(state.viewerUrl) && !elements.viewerFrameWrap.hidden;
}

function notifySidePanelClosed() {
  flushPendingNoteSave().catch(() => {});
  cleanupBookmarkIconObjectUrls();
  appStateSync.close();
  runtimeClient.notifyClosed();
}

function cleanupBookmarkIconObjectUrls() {
  // Bookmark Icon Object URL Cleanup Delegation (Release all session object URLs through the cache adapter before the Side Panel document is discarded.)
  bookmarkIconCache.cleanupObjectUrls();
}

function renderCaptures() {
  const filteredCaptures = state.captures.filter(matchesQuery);
  elements.captureCount.textContent = String(state.captures.length);
  elements.captureList.replaceChildren();

  if (!filteredCaptures.length) {
    const emptyState = document.createElement('p');
    emptyState.className = 'empty-state';
    emptyState.textContent = t(state.query ? 'emptyNoMatches' : 'emptyNoCaptures');
    elements.captureList.append(emptyState);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const capture of filteredCaptures) {
    fragment.append(renderCapture(capture));
  }
  elements.captureList.append(fragment);
}

function renderCapture(capture: CaptureRecord): HTMLElement {
  const clonedNode = elements.captureTemplate.content.firstElementChild?.cloneNode(true);
  if (!(clonedNode instanceof HTMLElement)) {
    throw new Error('Missing capture item template content.');
  }
  const node = clonedNode;
  const source = queryRequiredChild<HTMLAnchorElement>(node, '.capture-source');
  node.classList.add('is-note');
  applyDocumentI18n(node);

  queryRequiredChild<HTMLElement>(node, '.capture-kind').textContent = t('noteKind');
  queryRequiredChild<HTMLTimeElement>(node, '.capture-time').textContent = formatDate(capture.createdAt);
  queryRequiredChild<HTMLElement>(node, '.capture-text').textContent = capture.text;
  source.textContent = capture.title || capture.url || t('noSource');
  source.href = capture.url || '#';
  source.hidden = !capture.url;

  queryRequiredChild<HTMLButtonElement>(node, '.open-capture').addEventListener('click', () => openCapture(capture.url || ''));
  queryRequiredChild<HTMLButtonElement>(node, '.delete-capture').addEventListener('click', () => deleteCapture(capture.id));

  return node;
}

function matchesQuery(capture: CaptureRecord): boolean {
  // Capture Query Delegation (Keep inbox filtering semantics shared with focused regression tests.)
  return doesCaptureMatchQuery(capture, state.query);
}

function hasServiceWorkerBypassPolicy(url: string): boolean {
  // Navigation Policy Adapter Delegation (Resolve No-SW reload from the current Bookmark rail without keeping policy traversal in the UI adapter.)
  return navigationPolicyAdapter.hasServiceWorkerBypassPolicy(url);
}

function getExternalOpenMode(url: string): ExternalOpenMode {
  // Navigation Policy Adapter Delegation (Resolve main-window or Side Window launch mode from current Bookmark policy.)
  return navigationPolicyAdapter.getExternalOpenMode(url) || NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW;
}

function shouldOpenOutsideSidePanel(url: string): boolean {
  // Navigation Policy Adapter Delegation (Keep viewer launch branches independent from Bookmark rule traversal details.)
  return navigationPolicyAdapter.shouldOpenOutsideSidePanel(url);
}

async function refreshNavigationPolicy() {
  // Fresh Navigation Policy Read (Reload Bookmarks because Bookmark openMode is the rule source for side-panel, side-window, main-window, and no-SW decisions.)
  state.bookmarks = await loadPersistedBookmarks();
}

async function reapplyNavigationPolicyForCurrentViewer(options: NavigationReapplyOptions = {}): Promise<void> {
  if (!state.viewerUrl) return;
  if (!shouldReapplyNavigationPolicyForCurrentViewer(options)) return;

  try {
    // Current Viewer Policy Reapply (Re-run the existing open pipeline after a Bookmark openMode mutation so the visible page immediately reflects main-window, side-window, and no-SW policies.)
    await openUrlInSidePanel(state.viewerUrl, { skipStorage: true, skipPolicyRefresh: true });
  } catch (error) {
    setViewerStatus(t('openFailed'));
    setDropMessage(errorMessage(error), 'error');
  }
}

function shouldReapplyNavigationPolicyForCurrentViewer({ affectedRecord, previousPolicySignature }: NavigationReapplyOptions = {}): boolean {
  // Navigation Policy Reapply Delegation (Let the adapter decide whether local Bookmark edits or cross-panel policy changes affect the current viewer.)
  return navigationPolicyAdapter.shouldReapplyForCurrentViewer({ affectedRecord, previousPolicySignature });
}

function getNavigationPolicySignature(url: string): string {
  // Navigation Policy Signature Delegation (Expose the effective openMode for broadcast diff checks while the adapter owns policy resolution.)
  return navigationPolicyAdapter.getPolicySignature(url);
}

function normalizeComparableUrl(url: string): string {
  // Comparable URL Utility Delegation (Keep active Bookmark, note, and icon comparisons using one URL normalization helper.)
  return normalizeComparableUrlValue(url);
}

function getActiveNoteKey() {
  // Active Note Key Delegation (Keep fragment stripping and invalid-URL fallback in the note-capture helper.)
  return getActiveNoteKeyValue(state.activeTab);
}

async function loadPersistedAppState() {
  // Persisted State Load Delegation (Keep Side Panel startup code loading domain state while the facade owns store reads and record normalization.)
  return await persistedState.loadAppState();
}

async function loadPersistedBookmarks() {
  // Persisted Bookmark Load Delegation (Reuse the facade's Bookmark ordering and normalization contract across startup and cross-panel invalidations.)
  return await persistedState.loadBookmarks();
}

async function loadPersistedCaptures() {
  // Persisted Capture Load Delegation (Keep capture inbox normalization centralized for runtime events, startup, and legacy migration refreshes.)
  return await persistedState.loadCaptures();
}

async function loadPersistedNotes() {
  // Persisted Note Load Delegation (Keep note-record projection out of UI message handling.)
  return await persistedState.loadNotes();
}

async function persistBookmarks(bookmarks: BookmarkRecord[]): Promise<void> {
  // Persisted Bookmark Save Delegation (Let the facade own durable record shape and Bookmark-domain invalidation publication.)
  await persistedState.saveBookmarks(bookmarks);
}

async function persistNote(key: string, value: string): Promise<void> {
  // Persisted Note Save Delegation (Keep debounced editor saves independent from note record shape.)
  await persistedState.saveNote(key, value);
}

async function deletePersistedNote(key: string): Promise<void> {
  // Persisted Note Delete Delegation (Let the facade remove durable drafts and publish Notes-domain invalidations.)
  await persistedState.deleteNote(key);
}

async function persistPageState(overrides: Partial<PageStateRecord> = {}): Promise<void> {
  // Persisted Page State Save Delegation (Let the facade merge partial viewer updates with current Side Panel page state.)
  await persistedState.savePageState(overrides);
}

function setNoteStatus(text: string): void {
  elements.noteStatus.textContent = text;
}

function setSyncStatus(text: string): void {
  // Idle Status Fallback (Route background action feedback to the existing Viewer status pill only while no page is open, so active browsing keeps the URL visible.)
  if (!state.viewerUrl && elements.viewerStatus) elements.viewerStatus.textContent = text;
}

function setViewerStatus(text: string): void {
  // Update Viewer Status Text Safely (Set textContent of viewerStatus only if the element is available in DOM)
  if (elements.viewerStatus) elements.viewerStatus.textContent = text;
}

function setDropMessage(text: string, tone = 'neutral'): void {
  elements.dropMessage.textContent = text;
  elements.dropMessage.dataset.tone = tone;
}

function setBookmarkFormMessage(text: string, tone = 'neutral'): void {
  // Bookmark Form Message Delegation (Let the dialog controller own helper/error copy projection.)
  bookmarkDialogController.setFormMessage(text, tone);
}

async function sendRuntimeMessage(payload: RuntimePayload): Promise<RuntimeResponse> {
  // Runtime Client Delegation (Keep UI workflows focused on intent while the runtime client owns panel context envelopes and response normalization.)
  return await runtimeClient.send(payload);
}

function isRuntimeMessageForCurrentPanel(message: AppStateMessage): boolean {
  // Runtime Message Route Delegation (Keep targeted worker-event filtering consistent with outbound Side Panel message context.)
  return runtimeClient.isMessageForCurrentPanel(message);
}

function isCurrentPanelWindow(windowId: unknown): boolean {
  // Active Tab Event Window Filter (Ignore tab updates from other browser windows once the Side Panel knows its owning window.)
  return !Number.isInteger(state.panelWindowId)
    || !Number.isInteger(windowId)
    || windowId === state.panelWindowId;
}

function buildFallbackFaviconUrl(url: string): string {
  // Fallback Favicon Utility Delegation (Keep favicon fallback construction shared with Bookmark metadata and migration flows.)
  return buildFallbackFaviconUrlValue(url);
}

function getBookmarkInitial(title: string): string {
  // Bookmark Initial Utility Delegation (Keep text fallback generation shared with Bookmark renderers.)
  return getBookmarkInitialValue(title);
}

function formatDate(value: string): string {
  // Date Formatting Delegation (Render capture timestamps through the shared i18n date formatter.)
  return formatLocaleDate(value, getCurrentLocaleTag());
}

function normalizeActiveTab(value: unknown): ActiveTab | null {
  // Active Tab Snapshot Normalization (Accept worker responses only when they carry a tab-like object so UI state never stores arbitrary runtime payloads.)
  if (!value || typeof value !== 'object') return null;
  const tab = value as ActiveTab;
  return {
    id: Number.isInteger(tab.id) ? tab.id : undefined,
    title: typeof tab.title === 'string' ? tab.title : '',
    url: typeof tab.url === 'string' ? tab.url : '',
    favIconUrl: typeof tab.favIconUrl === 'string' ? tab.favIconUrl : '',
    windowId: Number.isInteger(tab.windowId) ? tab.windowId : undefined
  };
}

function normalizeBookmarkMeta(value: unknown): Partial<BookmarkRecord> {
  // Bookmark Metadata Normalization (Keep worker-fetched metadata optional and string-only before it is merged into a persisted Bookmark record.)
  if (!value || typeof value !== 'object') return {};
  const meta = value as Partial<BookmarkRecord>;
  return {
    title: typeof meta.title === 'string' ? meta.title : undefined,
    url: typeof meta.url === 'string' ? meta.url : undefined,
    faviconUrl: typeof meta.faviconUrl === 'string' ? meta.faviconUrl : undefined
  };
}

function errorMessage(error: unknown): string {
  // Unknown Error Message (Keep strict catch variables while preserving existing user-facing status text for runtime failures.)
  return error instanceof Error ? error.message : String(error || '');
}

async function flushPendingNoteSave() {
  // Pending Note Flush (Persist any queued draft before the panel closes or the active-tab note key changes.)
  if (typeof saveNote.flush === 'function') {
    await saveNote.flush();
  }
}
