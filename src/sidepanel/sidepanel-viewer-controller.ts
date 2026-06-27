import { NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW } from '../domain/navigation-policy.ts';
import {
  isStalePrepareError,
  isStaleWorkerError
} from './sidepanel-runtime-errors.ts';

type ViewerState = {
  viewerNavigationToken: string;
  viewerUrl: string;
  viewerUaMode: string;
  viewerLoadTimer: number;
};

type ViewerHistoryDirection = 'back' | 'forward';

type ViewerElements = {
  linkFrame: {
    src: string;
    contentWindow: Window | null;
    removeAttribute(name: string): void;
  };
  viewerFrameWrap: {
    hidden: boolean;
  };
  viewerModeLabel: {
    textContent: string;
    title: string;
  };
  viewerUrl: {
    textContent: string;
    title: string;
  };
};

type TimerApi = {
  clearTimeout(timer: number): void;
  setTimeout(callback: () => void, wait: number): number;
};

type BodyClassList = {
  add(name: string): void;
  remove(name: string): void;
};

type WebUrlValidation = {
  ok: boolean;
  url: string;
  reason: string;
};

type PreparedFrame = {
  url: string;
  navigationToken?: string;
  stale?: boolean;
  message: string;
  tone: string;
};

type ViewerControllerDependencies = {
  state: ViewerState;
  elements: ViewerElements;
  bodyClassList: BodyClassList;
  timerApi: TimerApi;
  cryptoApi: { randomUUID(): string };
  translate(key: string, substitutions?: unknown): string;
  validateWebUrl(value: unknown): WebUrlValidation;
  sendRuntimeMessage(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
  setViewerStatus(text: string): void;
  setDropMessage(text: string, tone?: string): void;
  setSyncStatus(text: string): void;
  syncViewerMenuDismissLayer(): void;
  updateSettingsMenuState(): void;
  renderBookmarks(): void;
  refreshNavigationPolicy(): Promise<void>;
  shouldOpenOutsideSidePanel(url: string): boolean;
  hasServiceWorkerBypassPolicy(url: string): boolean;
  getExternalOpenMode(url: string): string;
  requireServiceWorkerRecoveryPermissions(): Promise<void>;
  persistPageState(overrides?: Record<string, unknown>): Promise<void>;
  windowClose(): void;
};

type OpenOptions = {
  preserveServiceWorkerBlock?: boolean;
  skipPolicyRefresh?: boolean;
  skipStorage?: boolean;
};

type PrepareOptions = {
  preserveServiceWorkerBlock?: boolean;
  uaMode?: string;
  navigationToken?: string;
};

/**
 * Describes post-handoff behavior for opening the embedded viewer URL in the
 * main browser window, keeping close-on-success as an explicit caller choice
 * instead of baking one UI policy into the viewer controller.
 */
type OpenViewerInTabOptions = {
  closeSidePanelOnSuccess?: boolean;
};

const sidePanelFrameHistoryCommandType = 'SIDEPILOT_SIDE_PANEL_FRAME_HISTORY_COMMAND';

export function createSidePanelViewerController(deps: ViewerControllerDependencies) {
  // Viewer Controller Boundary (Coordinate iframe navigation state and worker preparation without keeping the state machine inside the top-level DOM adapter.)
  const {
    state,
    elements,
    bodyClassList,
    timerApi,
    cryptoApi,
    translate,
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
    windowClose
  } = deps;

  async function openUrlInSidePanel(url: string, options: OpenOptions = {}): Promise<void> {
    // Viewer Open Pipeline (Refresh Bookmark policy, prepare the iframe through the worker, and apply only the newest navigation token to the visible viewer.)
    const navigationToken = cryptoApi.randomUUID();
    state.viewerNavigationToken = navigationToken;
    if (!options.skipPolicyRefresh) {
      await refreshNavigationPolicy();
    }

    if (shouldOpenOutsideSidePanel(url)) {
      await openExternalOnlyUrl(url, options);
      return;
    }

    setViewerStatus(translate('preparingOpen'));
    setDropMessage(translate('preparingEmbedAndLoading'));
    const shouldPreserveServiceWorkerBlock = Boolean(options.preserveServiceWorkerBlock || hasServiceWorkerBypassPolicy(url));
    if (shouldPreserveServiceWorkerBlock) {
      await requireServiceWorkerRecoveryPermissions();
    }

    const preparedFrame = await prepareSidePanelFrame(url, {
      preserveServiceWorkerBlock: shouldPreserveServiceWorkerBlock,
      uaMode: state.viewerUaMode,
      navigationToken
    });
    if (navigationToken !== state.viewerNavigationToken) return;
    if (preparedFrame.stale) return;

    state.viewerUrl = preparedFrame.url;
    syncViewerUrlDisplay(preparedFrame.url);
    elements.linkFrame.src = preparedFrame.url;
    elements.viewerFrameWrap.hidden = false;
    syncViewerMenuDismissLayer();
    bodyClassList.add('viewer-active');
    updateViewerUaDisplay();
    updateSettingsMenuState();
    renderBookmarks();
    setViewerStatus(translate('opening'));
    setDropMessage(preparedFrame.message, preparedFrame.tone);

    timerApi.clearTimeout(state.viewerLoadTimer);
    state.viewerLoadTimer = timerApi.setTimeout(() => {
      setViewerStatus(translate('stillLoading'));
      setDropMessage(translate('longBlankMaybeBlocked'));
    }, 5000);

    if (!options.skipStorage) {
      await persistPageState({ viewerUrl: preparedFrame.url });
    }
  }

  async function openExternalOnlyUrl(url: string, options: OpenOptions = {}): Promise<void> {
    // External Viewer Handoff (Validate and send Bookmark policies that cannot stay embedded to Side Window or main-tab commands.)
    const validation = validateWebUrl(url);
    if (!validation.ok) {
      throw new Error(validation.reason);
    }

    const externalMode = getExternalOpenMode(validation.url);
    if (shouldOpenOutsideSidePanel(state.viewerUrl)) {
      await closeViewer();
    }

    if (externalMode === NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW) {
      await sendRuntimeMessage({ type: 'OPEN_WEB_URL_IN_SIDE_WINDOW', url: validation.url });
      setViewerStatus(translate('opened'));
      setDropMessage(translate('openedInSideWindow'), 'neutral');
    } else {
      await sendRuntimeMessage({ type: 'OPEN_WEB_URL', url: validation.url });
      setViewerStatus(translate('opened'));
      setDropMessage(translate('longBlankMaybeBlocked'), 'neutral');
    }

    if (!options.skipStorage && shouldOpenOutsideSidePanel(state.viewerUrl)) {
      await persistPageState({ viewerUrl: '' });
    }
  }

  async function handleEmbeddedFrameNavigation(url: string): Promise<void> {
    // Embedded Frame Navigation Request (Validate worker-observed iframe navigation before sending it through the normal viewer open pipeline.)
    const validation = validateWebUrl(url);
    if (!validation.ok) {
      setViewerStatus(translate('openFailed'));
      setDropMessage(validation.reason, 'error');
      return;
    }

    try {
      await openUrlInSidePanel(validation.url);
    } catch (error) {
      setViewerStatus(translate('openFailed'));
      setDropMessage(errorMessage(error), 'error');
    }
  }

  async function handleEmbeddedFrameLocationChange(url: string): Promise<void> {
    // Embedded Frame Location Sync (Accept browser-managed iframe redirects without forcing a second programmatic iframe reload.)
    const validation = validateWebUrl(url);
    if (!validation.ok) return;

    const comparableUrl = comparableViewerUrl(validation.url);
    const currentComparableUrl = comparableViewerUrl(state.viewerUrl);
    if (!comparableUrl) return;
    if (comparableUrl === currentComparableUrl) {
      await syncCurrentViewerUrl(validation.url);
      return;
    }

    await refreshNavigationPolicy();
    if (shouldOpenOutsideSidePanel(validation.url)) {
      state.viewerUrl = validation.url;
      await openExternalOnlyUrl(validation.url, { skipStorage: true });
      return;
    }

    await syncCurrentViewerUrl(validation.url);
  }

  async function syncCurrentViewerUrl(url: string): Promise<void> {
    // Current Frame URL Sync (Persist the iframe's full current URL, including hash-only route changes, without forcing another iframe navigation.)
    if (url === state.viewerUrl) return;

    state.viewerUrl = url;
    syncViewerUrlDisplay(url);
    updateSettingsMenuState();
    renderBookmarks();
    await persistPageState({ viewerUrl: url });
  }

  async function prepareSidePanelFrame(url: string, options: PrepareOptions = {}): Promise<PreparedFrame> {
    // Viewer Frame Preparation (Normalize worker responses and stale extension contexts into one prepared-frame result contract.)
    try {
      const response = await sendRuntimeMessage({
        type: 'PREPARE_SIDE_PANEL_FRAME',
        url,
        preserveServiceWorkerBlock: Boolean(options.preserveServiceWorkerBlock),
        uaMode: options.uaMode === 'desktop' ? 'desktop' : 'mobile',
        navigationToken: options.navigationToken || ''
      });
      return {
        url: stringFromValue(response.url),
        navigationToken: stringFromValue(response.navigationToken) || options.navigationToken || '',
        message: translate(response.rawIframe ? 'rawIframeOpening' : 'legalOpening'),
        tone: 'success'
      };
    } catch (error) {
      if (isStalePrepareError(error)) {
        return {
          url,
          navigationToken: options.navigationToken || '',
          stale: true,
          message: '',
          tone: 'neutral'
        };
      }

      if (!isStaleWorkerError(error)) {
        throw error;
      }

      return {
        url,
        message: translate('staleWorkerFallback'),
        tone: 'error'
      };
    }
  }

  async function restoreViewer(): Promise<void> {
    // Viewer Restore (Reapply persisted viewer state only when the current Bookmark policy still allows embedded Side Panel loading.)
    if (!state.viewerUrl) return;

    try {
      await refreshNavigationPolicy();
      if (shouldOpenOutsideSidePanel(state.viewerUrl)) {
        await closeViewer();
        return;
      }

      await openUrlInSidePanel(state.viewerUrl, {
        skipStorage: true,
        skipPolicyRefresh: true
      });
      setViewerStatus(translate('restored'));
      setDropMessage(translate('restoreHint'));
    } catch (error) {
      setViewerStatus(translate('restoreFailed'));
      setDropMessage(errorMessage(error), 'error');
    }
  }

  async function closeViewer(): Promise<void> {
    // Viewer Close (Clear iframe state, page-state persistence, and transient load timers together.)
    state.viewerNavigationToken = '';
    timerApi.clearTimeout(state.viewerLoadTimer);
    state.viewerUrl = '';
    elements.linkFrame.removeAttribute('src');
    syncViewerUrlDisplay('');
    elements.viewerFrameWrap.hidden = true;
    syncViewerMenuDismissLayer();
    bodyClassList.remove('viewer-active');
    updateSettingsMenuState();
    renderBookmarks();
    setViewerStatus(translate('waitingForLink'));
    setDropMessage(translate('dropMessageDefault'));
    await persistPageState({ viewerUrl: '' });
  }

  async function closeCurrentPage(): Promise<void> {
    // Current Page Close (Close the page when a viewer is active, otherwise request the browser to close the Side Panel itself.)
    if (!state.viewerUrl) {
      await closeSidePanel();
      return;
    }

    await closeViewer();
    setSyncStatus(translate('closedPage'));
  }

  async function closeSidePanel(): Promise<void> {
    // Side Panel Close Command (Ask the worker to close the panel first and fall back to window.close when the runtime context is unavailable.)
    try {
      await sendRuntimeMessage({ type: 'CLOSE_SIDE_PANEL_REQUEST' });
    } catch {
      windowClose();
    }
  }

  async function reloadViewer(): Promise<void> {
    // Viewer Reload (Re-run the current URL through the full open pipeline while preserving persisted page state.)
    if (!state.viewerUrl) return;

    try {
      await openUrlInSidePanel(state.viewerUrl, { skipStorage: true });
      setViewerStatus(translate('refreshed'));
    } catch (error) {
      setViewerStatus(translate('refreshFailed'));
      setDropMessage(errorMessage(error), 'error');
    }
  }

  /**
   * Opens the active viewer URL in the main browser window and lets each caller
   * decide whether the Side Panel should stay open after the handoff succeeds.
   */
  async function openViewerInTab(options: OpenViewerInTabOptions = {}): Promise<void> {
    if (!state.viewerUrl) return;

    try {
      await sendRuntimeMessage({ type: 'OPEN_WEB_URL', url: state.viewerUrl });
      setViewerStatus(translate('opened'));
      if (options.closeSidePanelOnSuccess) {
        await closeSidePanel();
      }
    } catch (error) {
      setViewerStatus(translate('openFailed'));
      setDropMessage(errorMessage(error), 'error');
    }
  }

  async function toggleViewerUaMode(): Promise<void> {
    // Viewer UA Toggle (Persist the next UA mode and reload the current page so worker header rules match the visible setting.)
    state.viewerUaMode = state.viewerUaMode === 'mobile' ? 'desktop' : 'mobile';
    await persistPageState({ viewerUaMode: state.viewerUaMode });
    updateViewerUaDisplay();
    updateSettingsMenuState();
    setSyncStatus(translate(state.viewerUaMode === 'mobile' ? 'switchedMobile' : 'switchedDesktop'));

    if (state.viewerUrl) {
      await openUrlInSidePanel(state.viewerUrl, { skipStorage: true });
    }
  }

  function updateViewerUaDisplay(): void {
    // Viewer UA Display (Project the current mobile/desktop user-agent mode onto the visible viewer chrome and settings menu state.)
    const isMobile = state.viewerUaMode === 'mobile';
    elements.viewerModeLabel.textContent = translate(isMobile ? 'mobile' : 'desktop');
    elements.viewerModeLabel.title = translate(isMobile ? 'mobileUaTitle' : 'desktopUaTitle');
    updateSettingsMenuState();
  }

  function syncViewerUrlDisplay(url: string): void {
    // Viewer URL Display (Keep the toolbar URL text and tooltip synchronized from one controller-owned projection.)
    elements.viewerUrl.textContent = url || '';
    elements.viewerUrl.title = url || '';
  }

  function handleViewerLoad(): void {
    // Viewer Load Completion (Clear the long-load warning timer once the iframe reports a load for the active viewer URL.)
    if (!state.viewerUrl) return;

    timerApi.clearTimeout(state.viewerLoadTimer);
    setViewerStatus(translate('loadComplete'));
    setDropMessage(translate('loadCompleteHint'));
  }

  /**
   * Sends Back/Forward hardware commands from the side-panel shell into the
   * embedded page, where the content script can legally move the cross-origin
   * iframe's own session history.
   */
  function traverseViewerHistory(direction: ViewerHistoryDirection): void {
    if (!state.viewerUrl || elements.viewerFrameWrap.hidden) return;

    elements.linkFrame.contentWindow?.postMessage({
      type: sidePanelFrameHistoryCommandType,
      direction
    }, getViewerFrameMessageTargetOrigin());
  }

  /**
   * Restricts parent-to-frame history messages to the currently visible frame
   * origin whenever the viewer URL is valid, falling back only when state has
   * already been cleared or cannot be parsed.
   */
  function getViewerFrameMessageTargetOrigin(): string {
    try {
      return new URL(state.viewerUrl).origin;
    } catch {
      return '*';
    }
  }

  return {
    closeCurrentPage,
    closeSidePanel,
    closeViewer,
    handleEmbeddedFrameLocationChange,
    handleEmbeddedFrameNavigation,
    handleViewerLoad,
    openExternalOnlyUrl,
    openUrlInSidePanel,
    openViewerInTab,
    prepareSidePanelFrame,
    reloadViewer,
    restoreViewer,
    syncViewerUrlDisplay,
    toggleViewerUaMode,
    traverseViewerHistory,
    updateViewerUaDisplay
  };
}

function comparableViewerUrl(value: string): string {
  try {
    const parsed = new URL(value);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || '');
}

function stringFromValue(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}
