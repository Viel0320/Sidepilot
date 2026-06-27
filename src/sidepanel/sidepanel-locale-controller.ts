import { getCurrentLocaleTag as normalizeLocaleTag } from './sidepanel-i18n.ts';

type LocaleMessages = Record<string, { message?: string }>;

type LocaleState = {
  testLocale: string;
  localeMessages: LocaleMessages | null;
  viewerUrl: string;
};

type StorageLocal = {
  set(record: Record<string, unknown>): Promise<void> | void;
};

type FetchResponse = {
  ok: boolean;
  json(): Promise<LocaleMessages>;
};

type LocaleControllerDependencies = {
  state: LocaleState;
  chromeStorageLocal: StorageLocal;
  getUiLanguage(): string | undefined;
  getLocaleResourceUrl(path: string): string;
  fetchImpl(url: string): Promise<FetchResponse>;
  documentElement: { lang: string };
  translate(key: string): string;
  applyDocumentI18n(): void;
  updateLocaleMenuState(): void;
  updateViewerUaDisplay(): void;
  updateSettingsMenuState(): void;
  syncViewerUrlDisplay(url: string): void;
  renderCurrentNote(): void;
  renderCaptures(): void;
  renderBookmarks(): void;
  setViewerStatus(text: string): void;
  setDropMessage(text: string, tone?: string): void;
  setSyncStatus(text: string): void;
};

export function createSidePanelLocaleController(deps: LocaleControllerDependencies) {
  // Locale Controller Boundary (Own test-locale loading and localized rerender orchestration without mixing it into Bookmark or Viewer workflows.)
  const {
    state,
    chromeStorageLocal,
    getUiLanguage,
    getLocaleResourceUrl,
    fetchImpl,
    documentElement,
    translate,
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
  } = deps;

  async function setTestLocale(locale: string): Promise<void> {
    // Test Locale Selection (Persist the selected override and immediately re-project all visible localized UI.)
    state.testLocale = locale;
    state.localeMessages = await loadLocaleMessages(locale);
    await chromeStorageLocal.set({ testLocale: locale });
    updateDocumentLocale();
    rerenderLocalizedUi();
  }

  async function loadLocaleMessages(locale: string): Promise<LocaleMessages | null> {
    // Locale Message Load (Fetch extension-packaged locale overrides only when a test locale is explicitly selected.)
    if (!locale) return null;

    try {
      const response = await fetchImpl(getLocaleResourceUrl(`_locales/${locale}/messages.json`));
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  function rerenderLocalizedUi(): void {
    // Localized UI Rerender (Refresh every visible text projection that depends on chrome.i18n or the selected test-locale override.)
    updateDocumentLocale();
    applyDocumentI18n();
    updateLocaleMenuState();
    updateViewerUaDisplay();
    updateSettingsMenuState();
    syncViewerUrlDisplay(state.viewerUrl);
    renderCurrentNote();
    renderCaptures();
    renderBookmarks();
    if (!state.viewerUrl) {
      setViewerStatus(translate('waitingForLink'));
      setDropMessage(translate('dropMessageDefault'));
      setSyncStatus(translate('ready'));
    }
  }

  function updateDocumentLocale(): void {
    // Document Locale Projection (Keep the document language aligned with the selected override or Chrome UI locale.)
    documentElement.lang = getCurrentLocaleTag();
  }

  function getCurrentLocaleTag(): string {
    // Locale Tag Lookup (Normalize Chrome underscore locale names before passing them to DOM lang and Intl APIs.)
    return normalizeLocaleTag(state.testLocale, getUiLanguage());
  }

  return {
    getCurrentLocaleTag,
    loadLocaleMessages,
    rerenderLocalizedUi,
    setTestLocale,
    updateDocumentLocale
  };
}
