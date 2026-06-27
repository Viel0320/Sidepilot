// Service Worker TypeScript Entrypoint (Keep Chrome MV3 lifecycle orchestration typed while reusable worker/domain behavior stays in focused modules.)
// Navigation Policy Module Import (Share URL validation, host coverage, and Bookmark-derived policy projection with the Side Panel adapter.)
import {
  findMatchingNavigationRule,
  normalizeWebUrl as normalizeNavigationWebUrl,
  projectBookmarkToNavigationRule
} from '../domain/navigation-policy.ts';
// App State Repository Import (Read Bookmark-derived policy from the same IndexedDB schema as the Side Panel without duplicating database bootstrap code.)
import {
  appendCaptureRecord,
  loadBookmarkRecords
} from '../infrastructure/app-state-repository.ts';
// Favicon Utility Import (Share favicon candidate parsing and MIME checks with the Side Panel icon cache so redirected icons follow the same compatibility rules.)
import {
  extractFaviconCandidates,
  isSupportedFaviconResponse,
  resolveFaviconUrl
} from '../domain/favicon-utils.ts';
// DNR Rule Builder Import (Keep declarativeNetRequest rule construction in one module while this worker owns Chrome API lifecycle calls.)
import {
  buildFrameOriginFallbackRule,
  buildSidePanelRuleUpdatePlan,
  buildMobileUserAgentRules,
  buildServiceWorkerBlockRules,
  buildSharedFrameCompatibilityRules,
  buildSideWindowMobileUaRule,
  getFrameCompatibilityRuleIds,
  getMobileUaRuleIds,
  getSidePanelRuleIds,
  getSideWindowRuleIds,
  SERVICE_WORKER_BLOCK_RULE_IDS,
  isSidePanelSiteRuleId,
  summarizeDnrSessionRule
} from '../domain/dnr-rule-builder.ts';
// Service Worker Message Router Import (Keep runtime message family classification out of the worker adapter so routing vocabulary changes stay localized.)
import {
  isCaptureMessage,
  isDiagnosticsMessage,
  isNavigationMessage,
  isSidePanelStateMessage
} from '../worker/service-worker-message-router.ts';
// Side Panel Rule Lease Registry Import (Keep dynamic host-specific DNR lease ownership behind a small registry while the worker remains the Chrome API adapter.)
import { createSidePanelRuleLeaseRegistry } from '../worker/side-panel-rule-leases.ts';

// Chrome Extension API Boundary (Use a local broad runtime declaration while the project keeps dependency scope limited to Vite, TypeScript, and CRXJS.)
declare const chrome: any;

type I18nSubstitutions = unknown;
type RuntimeMessage = Record<string, any>;
type RuntimeResponse = Record<string, any>;
type RuntimeSendResponse = (response: RuntimeResponse) => void;
type ChromeTab = Record<string, any>;
type ChromeWindow = Record<string, any>;
type ChromeRequestDetails = Record<string, any>;
type ChromeRuleMatchInfo = Record<string, any>;
type SidePanelInstanceRecord = {
  panelInstanceId: string;
  windowId: number | null;
  updatedAt: number;
};
type PreparedFrameRecord = {
  preparedAt: number;
  panelInstanceId: string;
  panelWindowId: number | null;
  navigationToken?: string;
  origin: string;
};
type CaptureRecord = {
  id: string;
  kind: string;
  text: string;
  title: string;
  url: string;
  createdAt: string;
};
type DnrDebugEvent = {
  ruleId: number;
  rulesetId?: string;
  timeStamp: number;
  request: ChromeRequestDetails;
};
type FrameRequestEvent = {
  timeStamp: number;
  requestId?: string;
  url: string;
  type?: string;
  method?: string;
  tabId?: number;
  frameId?: number;
  parentFrameId?: number;
  documentUrl?: string;
  initiator?: string;
};
type SidePanelRuleOptions = Record<string, any>;
type RuleUpdatePlan = {
  removeRuleIds: number[];
  addRules: any[];
};

const CAPTURES_LIMIT = 80;
const CONTEXT_MENU_CAPTURE = 'sidepilot:capture-selection';
const SIDE_PANEL_PATH = 'sidepanel.html';
const FRAME_COMPAT_RULE_IDS = getFrameCompatibilityRuleIds();
const MOBILE_UA_RULE_IDS = getMobileUaRuleIds();
const SIDE_PANEL_RULE_IDS = getSidePanelRuleIds();
const SIDE_WINDOW_RULE_IDS = getSideWindowRuleIds();
// Static Service Worker Rule Id View (Widen the imported literal tuple for membership checks while preserving the exact exported constant for build-time assertions.)
const STATIC_SERVICE_WORKER_BLOCK_RULE_IDS: readonly number[] = SERVICE_WORKER_BLOCK_RULE_IDS;
const RAW_IFRAME_HOSTS = ['keep.google.com'];
const SIDE_WINDOW_SESSION_KEY = 'sidePilotSideWindowId';
const SIDE_WINDOW_WIDTH = 480;
const SIDE_WINDOW_DEFAULT_HEIGHT = 800;
// Extension Shortcuts Page URL (Keep privileged chrome:// navigation fixed in the worker so callers cannot smuggle arbitrary browser-internal pages through a web navigation command.)
const EXTENSION_SHORTCUTS_PAGE_URL = 'chrome://extensions/shortcuts';
const SIDE_PANEL_STATE_KEY = 'sidePanelOpenByWindow';
const DNR_DIAGNOSTIC_WINDOW_MS = 10 * 60 * 1000;
const DNR_DEBUG_EVENTS_LIMIT = 80;
const FRAME_REQUEST_EVENTS_LIMIT = 80;
const BOOKMARK_FAVICON_PREFLIGHT_TIMEOUT_MS = 3000;
const STALE_PREPARE_ERROR_NAME = 'StaleSidePanelPrepareError';
const sidePanelOpenByWindow: Record<string, boolean> = {};
const dnrDebugEvents: DnrDebugEvent[] = [];
const frameRequestEvents: FrameRequestEvent[] = [];
const preparedFrames: Record<string, PreparedFrameRecord | number> = {};
const sidePanelInstancesById: Record<string, SidePanelInstanceRecord> = {};
const sidePanelInstanceIdsByWindow: Record<string, string> = {};
const latestSidePanelPrepareIdsByScope: Record<string, string> = {};
const sidePanelRuleLeaseRegistry = createSidePanelRuleLeaseRegistry();
let sidePanelRuleUpdateQueue: Promise<unknown> = Promise.resolve();
let dnrDebugObserverInstalled = false;
let frameRequestObserverInstalled = false;

function t(key: string, substitutions?: I18nSubstitutions): string {
  const args = Array.isArray(substitutions)
    ? substitutions.map((value) => String(value))
    : substitutions === undefined
      ? undefined
      : String(substitutions);
  return chrome?.i18n?.getMessage(key, args) || key;
}

chrome.runtime.onInstalled.addListener(async () => {
  await configureSidePanel();
  await refreshContextMenus();
  installDiagnosticObservers();
});

chrome.runtime.onStartup.addListener(async () => {
  await configureSidePanel();
  await refreshContextMenus();
  installDiagnosticObservers();
});

// Diagnostic Observer Bootstrap (Try to attach optional diagnostic observers whenever the worker wakes, not only during Chrome startup.) If optional permissions are absent this is a harmless no-op and the side panel can retry after a diagnose-triggered permission grant.
installDiagnosticObservers();

if (chrome.sidePanel.onOpened) {
  chrome.sidePanel.onOpened.addListener(async (info: { windowId?: number }) => {
    // Side Panel Window State (Track only concrete browser window ids so shortcut toggles do not confuse one open window with another.)
    if (!isConcreteWindowId(info.windowId)) return;

    sidePanelOpenByWindow[String(info.windowId)] = true;
    await setSidePanelOpenState(info.windowId, true);
  });
}

if (chrome.sidePanel.onClosed) {
  chrome.sidePanel.onClosed.addListener(async (info: { windowId?: number }) => {
    // Side Panel Window State Cleanup (Clear only the closing browser window so other open Side Panel instances keep their shortcut state.)
    if (!isConcreteWindowId(info.windowId)) return;

    delete sidePanelOpenByWindow[String(info.windowId)];
    await releaseSidePanelSiteRuleLeaseForWindow(info.windowId);
    await setSidePanelOpenState(info.windowId, false);
  });
}

function isSidePanelRuleMatch(ruleId: number, request: ChromeRequestDetails = {}): boolean {
  if (request.tabId === -1) return true;
  if (request.initiator === chrome.runtime.id || request.initiator === `chrome-extension://${chrome.runtime.id}`) return true;

  return isSidePanelSiteRule(ruleId)
    ? false
    : isExtensionUrl(request.documentUrl);
}

function isSidePanelRuleId(ruleId: unknown): boolean {
  return typeof ruleId === 'number'
    && (SIDE_PANEL_RULE_IDS.includes(ruleId) || isSidePanelSiteRule(ruleId));
}

function isSidePanelSiteRule(ruleId: number): boolean {
  return isSidePanelSiteRuleId(ruleId);
}

function isFrameCompatibilityRuleId(ruleId: unknown): boolean {
  return typeof ruleId === 'number'
    && (FRAME_COMPAT_RULE_IDS.includes(ruleId) || isLeasedFrameOriginFallbackRuleId(ruleId));
}

function isLeasedFrameOriginFallbackRuleId(ruleId: number): boolean {
  return sidePanelRuleLeaseRegistry.isLeasedFrameOriginFallbackRuleId(ruleId);
}

function isServiceWorkerBlockRuleId(ruleId: unknown): boolean {
  return typeof ruleId === 'number'
    && (STATIC_SERVICE_WORKER_BLOCK_RULE_IDS.includes(ruleId)
      || sidePanelRuleLeaseRegistry.isLeasedServiceWorkerBlockRuleId(ruleId));
}

function isSidePanelFrameRequest(details: ChromeRequestDetails = {}): boolean {
  if (details.tabId === -1) return true;
  if (details.initiator === `chrome-extension://${chrome.runtime.id}`) return true;
  return isExtensionUrl(details.documentUrl);
}

function isExtensionUrl(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith(`chrome-extension://${chrome.runtime.id}/`);
}

chrome.windows.onRemoved.addListener(async (windowId: number) => {
  delete sidePanelOpenByWindow[String(windowId)];
  await releaseSidePanelSiteRuleLeaseForWindow(windowId);
  forgetSidePanelInstancesForWindow(windowId);
  await setSidePanelOpenState(windowId, false);
  await forgetSideWindowIfClosed(windowId);
});

chrome.commands.onCommand.addListener(async (command: string, tab: ChromeTab) => {
  try {
    switch (command) {
      case 'open-side-panel':
        await toggleSidePanelForCurrentWindow(tab);
        break;
      default:
        break;
    }
  } catch (error) {
    console.warn(`[SidePilot] Command failed: ${command}`, error);
  }
});

chrome.contextMenus.onClicked.addListener(async (info: Record<string, any>, tab: ChromeTab) => {
  if (info.menuItemId !== CONTEXT_MENU_CAPTURE || !info.selectionText) return;

  const capture = buildCapture({
    text: info.selectionText,
    title: tab?.title,
    url: tab?.url
  });

  await storeCapture(capture);
  notifyPanel({ type: 'CAPTURE_CREATED', capture });
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender: unknown, sendResponse: RuntimeSendResponse) => {
  handleMessage(message)
    .then((response) => sendResponse({ ok: true, ...response }))
    .catch((error: unknown) => sendResponse({ ok: false, error: errorMessage(error), errorName: errorName(error) }));

  return true;
});

async function configureSidePanel(): Promise<void> {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.warn('[SidePilot] Failed to configure side panel behavior:', error);
  }
}

async function refreshContextMenus(): Promise<void> {
  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: CONTEXT_MENU_CAPTURE,
      title: t('contextMenuCaptureSelection'),
      contexts: ['selection']
    });
  } catch (error) {
    console.warn('[SidePilot] Failed to refresh context menus:', error);
  }
}

async function handleMessage(message: RuntimeMessage): Promise<RuntimeResponse> {
  // Message Router Delegation (Keep the top-level runtime message interface thin by forwarding each message family to a focused worker adapter.)
  const type = message?.type || '';

  if (isSidePanelStateMessage(type)) {
    return await handleSidePanelStateMessage(message);
  }

  if (isCaptureMessage(type)) {
    return await handleCaptureMessage(message);
  }

  if (isNavigationMessage(type)) {
    return await handleNavigationMessage(message);
  }

  if (isDiagnosticsMessage(type)) {
    return await handleDiagnosticsMessage(message);
  }

  throw new Error(`Unknown message type: ${type || 'empty'}`);
}

async function handleSidePanelStateMessage(message: RuntimeMessage): Promise<RuntimeResponse> {
  switch (message?.type) {
    case 'REGISTER_SIDE_PANEL_INSTANCE':
      return await registerSidePanelInstance(message);
    case 'GET_ACTIVE_TAB':
      return { tab: normalizeTab(await getActiveTab(message.panelWindowId)) };
    case 'SIDE_PANEL_CLOSED':
      await releaseSidePanelSiteRuleLease(message);
      forgetSidePanelInstance(message.panelInstanceId);
      markSidePanelClosed(resolvePanelWindowId(message));
      return {};
    case 'CLOSE_SIDE_PANEL_REQUEST':
      closeSidePanel(resolvePanelWindowId(message), message);
      return {};
    default:
      throw new Error(`Unknown message type: ${message?.type || 'empty'}`);
  }
}

async function registerSidePanelInstance(message: RuntimeMessage): Promise<RuntimeResponse> {
  // Side Panel Instance Registry (Bind a panel-generated instance id even when Chrome cannot provide a concrete window, so startup does not block persisted UI state.)
  const panelInstanceId = getPanelInstanceId(message);
  const windowId = await resolvePanelRegistrationWindowId(message);
  if (!panelInstanceId) {
    throw new Error('Unable to resolve side panel context.');
  }

  sidePanelInstancesById[panelInstanceId] = {
    panelInstanceId,
    windowId: Number.isInteger(windowId) ? windowId : null,
    updatedAt: Date.now()
  };
  if (isConcreteWindowId(windowId)) {
    sidePanelInstanceIdsByWindow[String(windowId)] = panelInstanceId;
    markSidePanelOpen(windowId);
  }

  return { panelInstanceId, windowId: Number.isInteger(windowId) ? windowId : null };
}

async function resolvePanelRegistrationWindowId(message: RuntimeMessage): Promise<number | null> {
  if (Number.isInteger(message?.panelWindowId)) return message.panelWindowId;
  if (Number.isInteger(message?.windowId)) return message.windowId;

  try {
    const currentWindow = await chrome.windows.getCurrent();
    return Number.isInteger(currentWindow?.id) ? currentWindow.id : null;
  } catch {
    return null;
  }
}

async function handleCaptureMessage(message: RuntimeMessage): Promise<RuntimeResponse> {
  switch (message?.type) {
    case 'CAPTURE_SELECTION':
      return { capture: await captureSelectionFromActiveTab(message) };
    default:
      throw new Error(`Unknown message type: ${message?.type || 'empty'}`);
  }
}

async function handleNavigationMessage(message: RuntimeMessage): Promise<RuntimeResponse> {
  switch (message?.type) {
    case 'PREPARE_SIDE_PANEL_FRAME':
      return await prepareSidePanelFrame(message.url, {
        preserveServiceWorkerBlock: Boolean(message.preserveServiceWorkerBlock),
        uaMode: message.uaMode === 'desktop' ? 'desktop' : 'mobile',
        panelInstanceId: message.panelInstanceId,
        panelWindowId: message.panelWindowId,
        navigationToken: message.navigationToken || ''
      });
    case 'FETCH_BOOKMARK_META':
      // Bookmark Metadata Message (Resolve page metadata in the worker while IndexedDB icon caching remains in the Side Panel adapter.)
      return { meta: await fetchBookmarkMeta(message.url) };
    case 'REQUEST_SIDE_PANEL_FRAME_NAVIGATION':
      return await requestSidePanelFrameNavigationForPanel(message.url, message);
    case 'SIDE_PANEL_FRAME_LOCATION_CHANGED':
      return await reportSidePanelFrameLocationForPanel(message.url, message);
    case 'MATCH_NAVIGATION_POLICY':
    case 'MATCH_SITE_BLACKLIST_POLICY':
      // Navigation Policy Lookup Message (Return only the matching derived rule so embedded pages can follow persisted policy without learning storage details.)
      return { match: await matchNavigationPolicy(message.url, message.mode) };
    case 'OPEN_WEB_URL':
      await openWebUrlInMainTab(message.url);
      return {};
    case 'OPEN_EXTENSION_SHORTCUTS_PAGE':
      await openExtensionShortcutsPage();
      return {};
    case 'OPEN_WEB_URL_IN_SIDE_WINDOW':
      return await openWebUrlInSideWindow(message.url);
    default:
      throw new Error(`Unknown message type: ${message?.type || 'empty'}`);
  }
}

async function handleDiagnosticsMessage(message: RuntimeMessage): Promise<RuntimeResponse> {
  switch (message?.type) {
    case 'DIAGNOSE_SIDE_PANEL_URL':
      return { diagnosis: await diagnoseSidePanelUrl(message.url) };
    case 'REFRESH_DIAGNOSTIC_OBSERVERS':
      installDiagnosticObservers();
      return {};
    default:
      throw new Error(`Unknown message type: ${message?.type || 'empty'}`);
  }
}

function installDiagnosticObservers(): void {
  installDnrDebugObserver();
  installFrameRequestObserver();
}

function installDnrDebugObserver(): void {
  // DNR Debug Observer Registration (Install the debug listener only when the diagnostic permission is present so startup still works under the narrower manifest.) The listener is idempotent because the worker can be re-entered after optional permission grants.
  if (dnrDebugObserverInstalled || !chrome.declarativeNetRequest?.onRuleMatchedDebug) return;

  try {
    chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(handleDnrRuleMatchedDebug);
    dnrDebugObserverInstalled = true;
  } catch {
    // Optional Permission Guard (Leave core navigation intact when Chrome exposes the debug event before the user has granted diagnostic access.) A later Diagnose-triggered permission refresh will retry this registration path.
  }
}

function handleDnrRuleMatchedDebug(info: ChromeRuleMatchInfo): void {
  const ruleId = info?.rule?.ruleId;
  if (!isSidePanelRuleId(ruleId)) return;
  if (!isSidePanelRuleMatch(ruleId, info.request)) return;

  dnrDebugEvents.unshift({
    ruleId,
    rulesetId: info.rule.rulesetId,
    timeStamp: info.timeStamp || Date.now(),
    request: {
      url: info.request?.url || '',
      method: info.request?.method || '',
      type: info.request?.type || '',
      tabId: info.request?.tabId,
      frameId: info.request?.frameId,
      initiator: info.request?.initiator || '',
      documentUrl: info.request?.documentUrl || ''
    }
  });

  dnrDebugEvents.splice(DNR_DEBUG_EVENTS_LIMIT);
}

function installFrameRequestObserver(): void {
  // WebRequest Frame Observer Registration (Keep iframe request tracing optional because it is only needed for diagnosis, not for basic browsing or bookmark navigation.) The listener is installed lazily so the worker can recover after permission changes without widening the install-time manifest.
  if (frameRequestObserverInstalled || !chrome.webRequest?.onBeforeRequest) return;

  try {
    chrome.webRequest.onBeforeRequest.addListener(
      handleFrameRequestObserved,
      {
        urls: ['http://*/*', 'https://*/*'],
        types: ['main_frame', 'sub_frame']
      }
    );
    frameRequestObserverInstalled = true;
  } catch {
    // Optional Permission Guard (Avoid failing the service worker when request tracing has not been granted yet.) The observer remains uninstalled so the Diagnose flow can retry after permissions.request succeeds.
  }
}

function handleFrameRequestObserved(details: ChromeRequestDetails): void {
  if (!isSidePanelFrameRequest(details)) return;

  frameRequestEvents.unshift({
    timeStamp: details.timeStamp || Date.now(),
    requestId: details.requestId,
    url: details.url,
    type: details.type,
    method: details.method,
    tabId: details.tabId,
    frameId: details.frameId,
    parentFrameId: details.parentFrameId,
    documentUrl: details.documentUrl || '',
    initiator: details.initiator || ''
  });

  frameRequestEvents.splice(FRAME_REQUEST_EVENTS_LIMIT);
}

async function openWebUrlInMainTab(value: unknown): Promise<void> {
  // Main Tab Web Navigation (Accept only normalized http/https URLs so ordinary webpage launches cannot open privileged Chrome pages.)
  await chrome.tabs.create({ url: normalizeWebUrl(value) });
}

async function openExtensionShortcutsPage(): Promise<void> {
  // Extension Shortcuts Navigation (Open the fixed Chrome shortcuts settings page through a dedicated command with no caller-supplied URL.)
  await chrome.tabs.create({ url: EXTENSION_SHORTCUTS_PAGE_URL });
}

async function requestSidePanelFrameNavigation(value: unknown): Promise<RuntimeResponse> {
  return await requestSidePanelFrameNavigationForPanel(value, {});
}

async function requestSidePanelFrameNavigationForPanel(value: unknown, message: RuntimeMessage): Promise<RuntimeResponse> {
  const url = normalizeWebUrl(value);
  const targetContext = getFrameMessageTargetContext(url, message);
  // Embedded navigation relay: Validate and forward the original clicked URL so the side-panel iframe performs the actual redirect chain like a normal browser surface.
  notifyPanel({
    type: 'SIDE_PANEL_FRAME_NAVIGATION_REQUESTED',
    url
  }, targetContext);
  return { url };
}

async function reportSidePanelFrameLocation(value: unknown): Promise<RuntimeResponse> {
  return await reportSidePanelFrameLocationForPanel(value, {});
}

async function reportSidePanelFrameLocationForPanel(value: unknown, message: RuntimeMessage): Promise<RuntimeResponse> {
  const url = normalizeWebUrl(value);
  const targetContext = getFrameMessageTargetContext(url, message);
  // Direct frame location relay: Validate and forward the iframe's actual loaded URL so the side-panel chrome mirrors native in-frame navigation without forcing another load.
  notifyPanel({
    type: 'SIDE_PANEL_FRAME_LOCATION_CHANGED',
    url
  }, targetContext);
  return { url };
}

async function openWebUrlInSideWindow(value: unknown): Promise<RuntimeResponse> {
  // Side Window Web Navigation (Keep companion-window launches on the same http/https-only contract as main-tab web navigation.)
  const url = normalizeWebUrl(value);
  const reusedWindowId = await reuseSideWindow(url);
  if (reusedWindowId) {
    return { url, windowId: reusedWindowId, reused: true };
  }

  // Companion window handoff: Open policy-matched sites in a first-party popup window so login cookies and service workers work normally, instead of the cross-origin side-panel iframe that strips them.
  const size = await computeSideWindowSize();
  // Mobile UA ordering: Create the popup on about:blank first so the per-tab mobile UA rule is installed before the real navigation; otherwise the first document request races the rule and loads with the desktop UA. (The taskbar icon stays the extension's icon regardless — Chrome ties an extension-created popup to the extension's identity and no window API can override it — so there is no point paying for an extra desktop-then-reload load.)
  const created = await chrome.windows.create({
    url: 'about:blank',
    type: 'popup',
    focused: true,
    ...size
  });
  const windowId = created?.id ?? null;
  const tabId = created?.tabs?.[0]?.id ?? null;
  await applySideWindowMobileUaRule(tabId);
  await setStoredSideWindowId(windowId);
  if (tabId) {
    await chrome.tabs.update(tabId, { url });
  }
  return { url, windowId, reused: false };
}

async function reuseSideWindow(url: string): Promise<number | null> {
  const windowId = await getStoredSideWindowId();
  if (!windowId) return null;

  try {
    // Single companion window: Reuse the existing side window so repeated launches navigate one popup instead of stacking new windows.
    const existing = await chrome.windows.get(windowId, { populate: true });
    const tab = existing.tabs?.[0];
    if (!tab?.id) return null;

    await applySideWindowMobileUaRule(tab.id);
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(windowId, { focused: true });
    return windowId;
  } catch {
    await setStoredSideWindowId(null);
    return null;
  }
}

async function computeSideWindowSize(): Promise<Record<string, number>> {
  try {
    const current = await chrome.windows.getCurrent();
    const height = Number.isInteger(current.height) ? current.height : SIDE_WINDOW_DEFAULT_HEIGHT;
    // Size-only request: Match the companion column's height to the current browser window but omit left/top so Chrome places it on-screen. Passing an explicit position past the window's right edge makes chrome.windows.create reject bounds that fall more than 50% off-screen (for example when the browser is maximized).
    return { width: SIDE_WINDOW_WIDTH, height };
  } catch {
    return { width: SIDE_WINDOW_WIDTH, height: SIDE_WINDOW_DEFAULT_HEIGHT };
  }
}

async function applySideWindowMobileUaRule(tabId: unknown): Promise<void> {
  if (!isConcreteTabId(tabId)) return;

  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: SIDE_WINDOW_RULE_IDS,
      addRules: [buildSideWindowMobileUaRule(tabId, true)]
    });
  } catch (error) {
    console.warn('[SidePilot] Retrying side window mobile UA rule without Client Hints:', error);
    try {
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: SIDE_WINDOW_RULE_IDS,
        addRules: [buildSideWindowMobileUaRule(tabId, false)]
      });
    } catch (fallbackError) {
      console.warn('[SidePilot] Failed to set side window mobile UA rule:', fallbackError);
    }
  }
}

async function getStoredSideWindowId(): Promise<number | null> {
  const data = await chrome.storage.session.get({ [SIDE_WINDOW_SESSION_KEY]: null });
  return data[SIDE_WINDOW_SESSION_KEY] || null;
}

async function setStoredSideWindowId(windowId: unknown): Promise<void> {
  await chrome.storage.session.set({ [SIDE_WINDOW_SESSION_KEY]: windowId || null });
}

async function forgetSideWindowIfClosed(windowId: number): Promise<void> {
  const storedWindowId = await getStoredSideWindowId();
  if (storedWindowId === windowId) {
    await setStoredSideWindowId(null);
    // The tab id is gone with the window, so drop its scoped mobile UA rule.
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: SIDE_WINDOW_RULE_IDS }).catch(() => {});
  }
}

async function matchNavigationPolicy(value: unknown, mode: unknown): Promise<RuntimeResponse | null> {
  // Bookmark Navigation Policy Match (Resolve iframe handoff rules from Bookmark openMode while preserving the legacy message name as a compatibility alias.)
  const url = normalizeWebUrl(value);
  const records = await loadNavigationPolicyRecords();
  const record = findMatchingNavigationRule(url, records, mode);

  return record ? {
    id: record.id,
    domain: record.domain,
    mode: record.mode
  } : null;
}

async function getActiveTab(windowId: number | null = null): Promise<ChromeTab | null> {
  const query = {
    active: true,
    ...(Number.isInteger(windowId) ? { windowId } : { currentWindow: true })
  };
  const [tab] = await chrome.tabs.query(query);
  if (!tab?.id) {
    throw new Error('No active tab found.');
  }
  return tab;
}

async function toggleSidePanelForCurrentWindow(tab: ChromeTab = {}): Promise<void> {
  // Shortcut Window Resolution (Resolve the focused browser window before toggling so command handling uses the same per-window state model as Side Panel open/close events.)
  const windowId = await getCurrentBrowserWindowId(tab);

  if (await isSidePanelOpenForWindow(windowId)) {
    closeSidePanel(windowId);
    return;
  }

  openSidePanel(windowId);
}

async function getCurrentBrowserWindowId(tab: ChromeTab = {}): Promise<number> {
  // Current Window Lookup (Prefer the command event tab window, then fall back to the last focused normal window before state reaches Side Panel storage.)
  if (isConcreteWindowId(tab?.windowId)) return tab.windowId;

  const currentWindow = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
  if (!isConcreteWindowId(currentWindow?.id)) {
    throw new Error('Unable to resolve current browser window.');
  }
  return currentWindow.id;
}

async function isSidePanelOpenForWindow(windowId: number): Promise<boolean> {
  // Side Panel Open State Read (Check the in-memory fast path first, then session storage so a restarted worker keeps per-window shortcut behavior.)
  return Boolean(sidePanelOpenByWindow[String(windowId)])
    || await getSidePanelOpenState(windowId);
}

function openSidePanel(windowId: number): void {
  try {
    markSidePanelOpen(windowId);
    const openResult = chrome.sidePanel.open({ windowId });
    if (openResult?.then) {
      openResult
        .catch((error: unknown) => {
          markSidePanelClosed(windowId);
          console.warn('[SidePilot] Failed to open side panel:', error);
        });
      return;
    }
  } catch (error) {
    markSidePanelClosed(windowId);
    console.warn('[SidePilot] Failed to open side panel:', error);
  }
}

function closeSidePanel(windowId: number, targetContext: RuntimeMessage = {}): void {
  if (chrome.sidePanel.close) {
    try {
      const closeResult = chrome.sidePanel.close({ windowId });
      if (closeResult?.then) {
        closeResult
          .then(() => markSidePanelClosed(windowId))
          .catch((error: unknown) => closeSidePanelWithResolvedWindow(error, windowId, targetContext));
        return;
      }

      markSidePanelClosed(windowId);
    } catch (error) {
      closeSidePanelByDisabling(error, windowId, targetContext);
    }
    return;
  }

  closeSidePanelByDisabling(null, windowId, targetContext);
}

function closeSidePanelWithResolvedWindow(originalError: unknown, fallbackWindowId: number, targetContext: RuntimeMessage = {}): void {
  chrome.windows.getCurrent((currentWindow: ChromeWindow) => {
    const actualWindowId = currentWindow?.id ?? fallbackWindowId;

    if (!chrome.sidePanel.close || actualWindowId === fallbackWindowId) {
      closeSidePanelByDisabling(originalError, fallbackWindowId, targetContext);
      return;
    }

    try {
      const closeResult = chrome.sidePanel.close({ windowId: actualWindowId });
      if (closeResult?.then) {
        closeResult
          .then(() => markSidePanelClosed(actualWindowId))
          .catch((error: unknown) => closeSidePanelByDisabling(error, actualWindowId, targetContext));
        return;
      }

      markSidePanelClosed(actualWindowId);
    } catch (error) {
      closeSidePanelByDisabling(error, actualWindowId, targetContext);
    }
  });
}

function closeSidePanelByDisabling(originalError: unknown, windowId: number, targetContext: RuntimeMessage = {}): void {
  if (originalError) {
    console.warn('[SidePilot] Falling back to side panel disable close:', originalError);
  }

  notifyPanel({ type: 'CLOSE_SIDE_PANEL' }, { ...targetContext, panelWindowId: windowId });

  const closeResult = chrome.sidePanel.setOptions({ enabled: false });
  const afterDisabled = () => {
    markSidePanelClosed(windowId);
    setTimeout(() => {
      try {
        const enableResult = chrome.sidePanel.setOptions({ path: SIDE_PANEL_PATH, enabled: true });
        if (enableResult?.catch) {
          enableResult.catch((error: unknown) => console.warn('[SidePilot] Failed to re-enable side panel:', error));
        }
      } catch (error) {
        console.warn('[SidePilot] Failed to re-enable side panel:', error);
      }
      configureSidePanel();
    }, 120);
  };

  if (closeResult?.then) {
    closeResult
      .then(afterDisabled)
      .catch((error: unknown) => console.warn('[SidePilot] Failed to disable side panel:', error));
    return;
  }

  afterDisabled();
}

function markSidePanelOpen(windowId: number): void {
  // Side Panel Open Mark (Persist only concrete window ids so fallback sentinel values never become durable state keys.)
  if (!isConcreteWindowId(windowId)) return;

  sidePanelOpenByWindow[String(windowId)] = true;

  setSidePanelOpenState(windowId, true).catch((error) => {
    console.warn('[SidePilot] Failed to persist side panel state:', error);
  });
}

function markSidePanelClosed(windowId: number): void {
  // Side Panel Closed Mark (Clear only the resolved browser window to keep parallel windows independent.)
  if (!isConcreteWindowId(windowId)) return;

  delete sidePanelOpenByWindow[String(windowId)];

  setSidePanelOpenState(windowId, false).catch((error) => {
    console.warn('[SidePilot] Failed to persist side panel state:', error);
  });
}

async function captureSelectionFromActiveTab(message: RuntimeMessage = {}): Promise<CaptureRecord> {
  const tab = await getActiveTab(message.panelWindowId);

  if (!tab) {
    throw new Error('No active tab found.');
  }

  if (!isScriptableUrl(tab.url)) {
    throw new Error(t('selectionCaptureBlocked'));
  }

  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const selectedText = window.getSelection()?.toString().trim() || '';
      return {
        selectedText,
        title: document.title,
        url: location.href
      };
    }
  });

  const result = injection?.result;
  if (!result?.selectedText) {
    throw new Error(t('noSelectedText'));
  }

  const capture = buildCapture({
    text: result.selectedText,
    title: result.title || tab.title,
    url: result.url || tab.url
  });

  await storeCapture(capture);
  notifyPanel({ type: 'CAPTURE_CREATED', capture }, message);
  return capture;
}

async function storeCapture(capture: CaptureRecord): Promise<void> {
  // Capture Repository Append (Store shortcut and context-menu captures through IndexedDB so simultaneous panel edits cannot overwrite worker writes.)
  await appendCaptureRecord(capture, CAPTURES_LIMIT);
}

async function prepareSidePanelFrame(value: unknown, options: SidePanelRuleOptions = {}): Promise<RuntimeResponse> {
  const url = normalizeWebUrl(value);
  const preparedAt = Date.now();
  const prepareId = `${preparedAt}:${crypto.randomUUID()}`;
  const parsedUrl = new URL(url);
  const prepareScopeKey = getSidePanelPrepareScopeKey(parsedUrl, options);
  latestSidePanelPrepareIdsByScope[prepareScopeKey] = prepareId;
  const useMobileUserAgent = options.uaMode !== 'desktop';

  if (options.preserveServiceWorkerBlock) {
    // No-SW reload: An already-installed service worker activates from disk without re-requesting its script, so the DNR /sw.js block cannot dislodge it on its own. Clear this origin's service workers and cache storage before the frame loads; the DNR rule then stops a fresh one from registering. Cookies and localStorage are left intact so login state survives.
    await clearSiteServiceWorkerState(parsedUrl);
  }

  if (shouldLoadRawIframe(url)) {
    assertLatestSidePanelPrepare(prepareScopeKey, prepareId);
    await installSidePanelRules(parsedUrl, {
      ...options,
      useFrameCompatibility: false,
      useMobileUserAgent,
      includeClientHints: true
    });
    assertLatestSidePanelPrepare(prepareScopeKey, prepareId);
    rememberPreparedFrame(url, preparedAt, options);
    return {
      url,
      preparedAt,
      navigationToken: options.navigationToken || '',
      rawIframe: true
    };
  }

  assertLatestSidePanelPrepare(prepareScopeKey, prepareId);
  await setFrameCompatibilityRules(url, options);
  assertLatestSidePanelPrepare(prepareScopeKey, prepareId);
  rememberPreparedFrame(url, preparedAt, options);
  return {
    url,
    preparedAt,
    navigationToken: options.navigationToken || ''
  };
}

function assertLatestSidePanelPrepare(scopeKey: string, prepareId: string): void {
  // Scoped Stale Prepare Guard (Prevent slower frame preparations inside the same panel/window from winning without letting another window's navigation cancel this one.) This keeps multi-window opens independent while preserving last-navigation-wins behavior per panel.
  if (prepareId !== latestSidePanelPrepareIdsByScope[scopeKey]) {
    const error = new Error('A newer side panel frame preparation superseded this request.');
    error.name = STALE_PREPARE_ERROR_NAME;
    throw error;
  }
}

function getSidePanelPrepareScopeKey(parsedUrl: URL, context: RuntimeMessage = {}): string {
  // Prepare Scope Key (Use the same panel/window/origin shape as DNR site leases so stale-navigation checks match the runtime rule ownership boundary.)
  return sidePanelRuleLeaseRegistry.getLeaseKey(parsedUrl, context);
}

function rememberPreparedFrame(url: string, preparedAt: number, context: RuntimeMessage = {}): void {
  // Prepared Frame Context (Remember which Side Panel prepared a URL so later iframe-originated messages can be routed back to that panel even though content scripts cannot know the panel id.)
  preparedFrames[normalizeComparableUrl(url)] = {
    preparedAt,
    panelInstanceId: getPanelInstanceId(context),
    panelWindowId: Number.isInteger(context.panelWindowId) ? context.panelWindowId : null,
    navigationToken: context.navigationToken || '',
    origin: safeOrigin(url)
  };
}

async function clearSiteServiceWorkerState(parsedUrl: URL): Promise<void> {
  const origin = parsedUrl?.origin;
  if (!origin || origin === 'null') return;
  if (!chrome.browsingData?.remove) return;

  try {
    // Origin-scoped wipe: The origins filter limits removal to exactly this site for serviceWorkers and cacheStorage. cookies and localStorage are deliberately omitted so the no-SW reload keeps the user logged in.
    await chrome.browsingData.remove(
      { origins: [origin] },
      { serviceWorkers: true, cacheStorage: true }
    );
  } catch (error) {
    console.warn('[SidePilot] Failed to clear service worker state for', origin, error);
  }
}

function shouldLoadRawIframe(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return RAW_IFRAME_HOSTS.includes(hostname);
  } catch {
    return false;
  }
}

async function setFrameCompatibilityRules(url: string, options: SidePanelRuleOptions = {}): Promise<void> {
  const parsedUrl = new URL(url);
  const useMobileUserAgent = options.uaMode !== 'desktop';

  try {
    await installSidePanelRules(parsedUrl, {
      ...options,
      useFrameCompatibility: true,
      useMobileUserAgent,
      includeClientHints: true
    });
  } catch (error) {
    console.warn('[SidePilot] Retrying side panel rules without Client Hints:', error);
    try {
      await installSidePanelRules(parsedUrl, {
        ...options,
        useFrameCompatibility: true,
        useMobileUserAgent,
        includeClientHints: false
      });
    } catch (fallbackError) {
      console.warn('[SidePilot] Retrying side panel rules with fallback scope:', fallbackError);
      await installSidePanelRules(parsedUrl, {
        ...options,
        useFrameCompatibility: true,
        useMobileUserAgent,
        includeClientHints: false,
        includeExtensionInitiatorRule: false
      });
    }
  }
}

async function installSidePanelRules(parsedUrl: URL, options: SidePanelRuleOptions = {}): Promise<void> {
  // Side Panel Rule Install Split (Refresh shared extension-scoped rules separately from leased host rules so one panel's site policy does not evict another panel's host fallback.)
  const includeExtensionInitiatorRule = options.includeExtensionInitiatorRule !== false;
  const sharedRules = [
    ...(options.useFrameCompatibility
      ? buildSharedFrameCompatibilityRules(includeExtensionInitiatorRule, options.useMobileUserAgent, options.includeClientHints, chrome.runtime.id)
      : []),
    ...buildMobileUserAgentRules(includeExtensionInitiatorRule, options.includeClientHints, options.useMobileUserAgent, chrome.runtime.id)
  ];
  const lease = sidePanelRuleLeaseRegistry.getLease(parsedUrl, options);
  const siteRules = [
    ...(options.useFrameCompatibility
      ? [buildFrameOriginFallbackRule(parsedUrl, lease.frameOriginFallbackRuleId, options.includeClientHints)]
      : []),
    ...buildServiceWorkerBlockRules(parsedUrl, options.preserveServiceWorkerBlock, lease.serviceWorkerBlockRuleId)
  ];

  await updateSidePanelRequestRules(buildSidePanelRuleUpdatePlan(lease.ruleIds, sharedRules, siteRules));
}

async function releaseSidePanelSiteRuleLease(context: RuntimeMessage = {}): Promise<void> {
  // Site Rule Lease Release (Remove a closing panel's host-specific rules while leaving shared Side Panel rules and other panel leases intact.)
  const key = sidePanelRuleLeaseRegistry.getLeaseKeyFromContext(context);
  if (!key) return;

  await releaseSidePanelSiteRuleLeaseByKey(key);
}

async function releaseSidePanelSiteRuleLeaseForWindow(windowId: number): Promise<void> {
  // Window Lease Release (Drop the leased host rules associated with a browser window when its Side Panel or window closes.) Try both panel and window keys because early navigations can lease before the panel registry finishes binding an instance id.
  const panelInstanceId = sidePanelInstanceIdsByWindow[String(windowId)];
  const keys = [
    panelInstanceId ? `panel:${panelInstanceId}` : '',
    `window:${windowId}`
  ].filter(Boolean);

  for (const key of keys) {
    await releaseSidePanelSiteRuleLeaseByKey(key);
  }
}

async function releaseSidePanelSiteRuleLeaseByKey(key: string): Promise<void> {
  const lease = sidePanelRuleLeaseRegistry.releaseLeaseByKey(key);
  if (!lease) return;

  delete latestSidePanelPrepareIdsByScope[key];
  await updateSidePanelRequestRules({
    removeRuleIds: lease.ruleIds || [],
    addRules: []
  }).catch((error) => {
    console.warn('[SidePilot] Failed to release side panel site DNR rules:', error);
  });
}

async function updateSidePanelRequestRules({ removeRuleIds, addRules }: RuleUpdatePlan): Promise<void> {
  // DNR Session Rule Queue (Serialize side-panel rule replacement because updateSessionRules is global for the extension and concurrent replacements can interleave.)
  const update = sidePanelRuleUpdateQueue.then(() => chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds,
    addRules
  }));
  sidePanelRuleUpdateQueue = update.catch(() => {});
  await update;
}

async function getSidePanelOpenState(windowId: number): Promise<boolean> {
  const states = await getSidePanelOpenStates();
  return Boolean(states[String(windowId)]);
}

async function setSidePanelOpenState(windowId: number, isOpen: boolean): Promise<void> {
  const states = await getSidePanelOpenStates();
  const key = String(windowId);

  if (isOpen) {
    states[key] = true;
  } else {
    delete states[key];
  }

  await chrome.storage.session.set({ [SIDE_PANEL_STATE_KEY]: states });
}

async function getSidePanelOpenStates(): Promise<Record<string, boolean>> {
  const data = await chrome.storage.session.get({ [SIDE_PANEL_STATE_KEY]: {} });
  return data[SIDE_PANEL_STATE_KEY] || {};
}

async function fetchBookmarkMeta(value: unknown): Promise<RuntimeResponse> {
  const url = normalizeWebUrl(value);
  const response = await fetch(url, {
    redirect: 'follow'
  });

  if (!response.ok) {
    throw new Error(`Target page request failed: HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  const html = contentType.includes('text/html') ? await response.text() : '';
  const title = extractTitle(html) || new URL(response.url || url).hostname;
  const faviconUrl = await resolveBookmarkFaviconUrl(html, response.url || url);

  return {
    title: compactText(title),
    faviconUrl,
    url: response.url || url
  };
}

async function diagnoseSidePanelUrl(value: unknown): Promise<RuntimeResponse> {
  const url = normalizeWebUrl(value);
  const rawIframe = shouldLoadRawIframe(url);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  const diagnosticStart = getDiagnosticStartTime(url, startedAt);
  const matchedRuleSummaryPromise = summarizeMatchedRules(url, diagnosticStart);
  const frameRequestSummary = summarizeFrameRequests(url, diagnosticStart);

  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal
    });
    const headers = collectDiagnosticHeaders(response.headers);
    const contentType = response.headers.get('content-type') || '';
    const html = contentType.includes('text/html') ? await response.text() : '';
    const htmlSample = html.slice(0, 250000);

    return {
      requestedUrl: url,
      finalUrl: response.url || url,
      rawIframe,
      redirected: response.redirected,
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      elapsedMs: Date.now() - startedAt,
      contentType,
      title: extractTitle(htmlSample),
      headers,
      frameRisk: analyzeFrameRisk(headers, htmlSample),
      sessionRules: await summarizeSessionRules(),
      matchedRules: await matchedRuleSummaryPromise,
      frameRequests: frameRequestSummary
    };
  } catch (error: unknown) {
    return {
      requestedUrl: url,
      rawIframe,
      ok: false,
      elapsedMs: Date.now() - startedAt,
      error: errorName(error) === 'AbortError' ? t('requestTimeout') : errorMessage(error),
      sessionRules: await summarizeSessionRules(),
      matchedRules: await matchedRuleSummaryPromise,
      frameRequests: frameRequestSummary
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function collectDiagnosticHeaders(headers: Headers): Record<string, string> {
  const interestingHeaders = [
    'content-security-policy',
    'content-security-policy-report-only',
    'x-frame-options',
    'frame-options',
    'cross-origin-opener-policy',
    'cross-origin-embedder-policy',
    'cross-origin-resource-policy',
    'set-cookie',
    'location',
    'server',
    'content-type'
  ];

  return interestingHeaders.reduce<Record<string, string>>((result, header) => {
    const value = headers.get(header);
    if (value) {
      result[header] = value;
    }
    return result;
  }, {});
}

function analyzeFrameRisk(headers: Record<string, string>, html: string): string[] {
  const risks: string[] = [];
  const csp = `${headers['content-security-policy'] || ''} ${headers['content-security-policy-report-only'] || ''}`.trim();
  const xFrameOptions = headers['x-frame-options'] || headers['frame-options'] || '';

  if (/frame-ancestors/i.test(csp)) {
    risks.push('Response headers include frame-ancestors, which may block iframe embedding.');
  }

  if (xFrameOptions) {
    risks.push(`Response headers include X-Frame-Options/frame-options: ${xFrameOptions}`);
  }

  if (headers['cross-origin-resource-policy']) {
    risks.push(`Response headers include Cross-Origin-Resource-Policy: ${headers['cross-origin-resource-policy']}`);
  }

  if (headers['cross-origin-opener-policy']) {
    risks.push(`Response headers include Cross-Origin-Opener-Policy: ${headers['cross-origin-opener-policy']}`);
  }

  if (headers['cross-origin-embedder-policy']) {
    risks.push(`Response headers include Cross-Origin-Embedder-Policy: ${headers['cross-origin-embedder-policy']}`);
  }

  if (/\btop\s*!==?\s*self\b|\bself\s*!==?\s*top\b|\bwindow\.top\s*!==?\s*window\.self\b|\btop\.location\b|\bparent\.location\b/i.test(html)) {
    risks.push('HTML/scripts appear to contain frame-busting logic.');
  }

  if (/SameSite=(Lax|Strict)/i.test(headers['set-cookie'] || '')) {
    risks.push('Cookie uses SameSite=Lax/Strict, so login state may not be available in an extension iframe.');
  }

  return risks.length ? risks : ['No typical iframe rejection signal was found in the visible response.'];
}

async function summarizeSessionRules(): Promise<Array<Record<string, any>>> {
  try {
    const rules = await chrome.declarativeNetRequest.getSessionRules();
    return rules
      .filter((rule: Record<string, any>) => isSidePanelRuleId(rule.id))
      .map(summarizeDnrSessionRule);
  } catch (error: unknown) {
    return [{ error: errorMessage(error) }];
  }
}

async function summarizeMatchedRules(url: string, minTimeStamp: number): Promise<RuntimeResponse> {
  const matchedRuleIds: number[] = [];
  const targetOrigin = safeOrigin(url);
  const recentDebugEvents = dnrDebugEvents
    .filter((event) => event.timeStamp >= minTimeStamp)
    .filter((event) => !targetOrigin || safeOrigin(event.request?.url) === targetOrigin)
    .slice(0, 20);

  try {
    if (!chrome.declarativeNetRequest.getMatchedRules) {
      return {
        supported: false,
        reason: 'This browser does not support chrome.declarativeNetRequest.getMatchedRules().',
        ruleIds: matchedRuleIds,
        matchedFrameCompatibility: false,
        matchedServiceWorkerBlock: false,
        matchedMobileUserAgent: false,
        debugEvents: recentDebugEvents
      };
    }

    const matchedRules = await chrome.declarativeNetRequest.getMatchedRules({ minTimeStamp });
    for (const item of matchedRules.rulesMatchedInfo || []) {
      const ruleId = item.rule?.ruleId;
      if (!isSidePanelRuleId(ruleId)) continue;
      if (targetOrigin && item.request?.url && safeOrigin(item.request.url) !== targetOrigin) continue;
      if (!matchedRuleIds.includes(ruleId)) {
        matchedRuleIds.push(ruleId);
      }
    }

    return {
      supported: true,
      inspectedSince: new Date(minTimeStamp).toISOString(),
      ruleIds: matchedRuleIds,
      matchedFrameCompatibility: matchedRuleIds.some(isFrameCompatibilityRuleId),
      matchedServiceWorkerBlock: matchedRuleIds.some(isServiceWorkerBlockRuleId),
      matchedMobileUserAgent: matchedRuleIds.some((ruleId) => MOBILE_UA_RULE_IDS.includes(ruleId)),
      debugEvents: recentDebugEvents
    };
  } catch (error: unknown) {
    return {
      supported: false,
      reason: errorMessage(error),
      ruleIds: matchedRuleIds,
      matchedFrameCompatibility: matchedRuleIds.some(isFrameCompatibilityRuleId),
      matchedServiceWorkerBlock: matchedRuleIds.some(isServiceWorkerBlockRuleId),
      matchedMobileUserAgent: matchedRuleIds.some((ruleId) => MOBILE_UA_RULE_IDS.includes(ruleId)),
      debugEvents: recentDebugEvents
    };
  }
}

function summarizeFrameRequests(url: string, minTimeStamp: number): FrameRequestEvent[] {
  const targetOrigin = safeOrigin(url);
  return frameRequestEvents
    .filter((event) => event.timeStamp >= minTimeStamp)
    .filter((event) => !targetOrigin || safeOrigin(event.url) === targetOrigin)
    .slice(0, 12);
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

function getDiagnosticStartTime(url: string, fallbackTime: number): number {
  const preparedAt = getPreparedFrameRecord(url)?.preparedAt;
  if (preparedAt) {
    return Math.max(preparedAt - 1000, fallbackTime - DNR_DIAGNOSTIC_WINDOW_MS);
  }

  return fallbackTime - DNR_DIAGNOSTIC_WINDOW_MS;
}

async function resolveBookmarkFaviconUrl(html: string, pageUrl: string): Promise<string> {
  // Redirected Favicon Resolution (Probe declared favicon candidates through redirects before storing the bookmark URL so CDN-backed icons do not fail later in the Side Panel cache.)
  const candidates = extractFaviconCandidates(html, pageUrl);

  for (const candidate of candidates) {
    const redirectedUrl = await resolveRedirectedFaviconUrl(candidate).catch(() => '');
    if (redirectedUrl) return redirectedUrl;
  }

  return resolveFaviconUrl(html, pageUrl);
}

async function resolveRedirectedFaviconUrl(url: string): Promise<string> {
  // Favicon Redirect Probe (Use HEAD first to discover the final icon URL cheaply, then fall back to a tiny GET for servers that reject HEAD.)
  const headResult = await probeFaviconUrl(url, 'HEAD').catch(() => '');
  if (headResult) return headResult;

  return await probeFaviconUrl(url, 'GET');
}

async function probeFaviconUrl(url: string, method: 'HEAD' | 'GET'): Promise<string> {
  // Favicon Probe Request (Follow redirects with a short timeout so bookmark metadata remains responsive even when a site's icon endpoint stalls.)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), BOOKMARK_FAVICON_PREFLIGHT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: method === 'GET' ? { Range: 'bytes=0-0' } : undefined
    });
    if (!response.ok) return '';

    const finalUrl = response.url || url;
    return isSupportedFaviconResponse(response.headers.get('content-type') || '', finalUrl)
      ? finalUrl
      : '';
  } finally {
    clearTimeout(timeoutId);
  }
}

function getFrameMessageTargetContext(url: string, message: RuntimeMessage = {}): RuntimeMessage {
  // Frame Message Target Resolution (Prefer explicit panel context, then fall back to the most recent prepared frame for the URL/origin so iframe redirects target the panel that loaded them.)
  if (getPanelInstanceId(message) || Number.isInteger(message.panelWindowId)) {
    return message;
  }

  const record = getPreparedFrameRecord(url);
  if (!record) return message;
  return {
    ...message,
    panelInstanceId: record.panelInstanceId,
    panelWindowId: record.panelWindowId
  };
}

function getPreparedFrameRecord(url: string): PreparedFrameRecord | null {
  const comparableUrl = normalizeComparableUrl(url);
  const exactRecord = preparedFrames[comparableUrl];
  if (exactRecord) return normalizePreparedFrameRecord(exactRecord);

  const targetOrigin = safeOrigin(url);
  if (!targetOrigin) return null;

  return Object.values(preparedFrames)
    .map(normalizePreparedFrameRecord)
    .filter((record) => record.origin === targetOrigin)
    .sort((left, right) => right.preparedAt - left.preparedAt)[0] || null;
}

function normalizePreparedFrameRecord(record: PreparedFrameRecord | number): PreparedFrameRecord {
  // Prepared Frame Record Compatibility (Support older numeric entries while newer records carry routing context for panel-scoped iframe messages.)
  return typeof record === 'number'
    ? { preparedAt: record, panelInstanceId: '', panelWindowId: null, origin: '' }
    : {
      preparedAt: record?.preparedAt || 0,
      panelInstanceId: record?.panelInstanceId || '',
      panelWindowId: Number.isInteger(record?.panelWindowId) ? record.panelWindowId : null,
      navigationToken: record?.navigationToken || '',
      origin: record?.origin || ''
    };
}

function normalizeComparableUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return '';
  }
}

function extractTitle(html: string): string {
  if (!html) return '';

  return (
    matchMetaContent(html, 'property', 'og:title') ||
    matchMetaContent(html, 'name', 'twitter:title') ||
    html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ||
    ''
  )
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function matchMetaContent(html: string, attributeName: string, attributeValue: string): string {
  const escapedName = escapeRegExp(attributeName);
  const escapedValue = escapeRegExp(attributeValue);
  const tagPattern = new RegExp(`<meta\\b(?=[^>]*\\b${escapedName}\\s*=\\s*["']${escapedValue}["'])[^>]*>`, 'i');
  const tag = html.match(tagPattern)?.[0] || '';
  return tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] || '';
}

function escapeRegExp(value: string): string {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function loadNavigationPolicyRecords(): Promise<any[]> {
  // Bookmark-derived rules: openMode rules now live on bookmarks. Project each ruled bookmark to a {domain, mode} record keyed by the bookmark's host so policy lookups keep the same shape content scripts already expect.
  const bookmarks = await loadBookmarkRecords();
  return bookmarks
    .map(projectBookmarkToRule)
    .filter(Boolean);
}

function projectBookmarkToRule(bookmark: Record<string, any>): any {
  // Bookmark Policy Projection Adapter (Expose the legacy rule-record shape while the shared Navigation Policy module owns projection semantics.)
  return projectBookmarkToNavigationRule(bookmark);
}

function notifyPanel(payload: RuntimeMessage, targetContext: RuntimeMessage = {}): void {
  // Targeted Panel Notification (Attach the resolved panel instance/window route so only the Side Panel that caused the worker event consumes it; legacy untargeted events remain possible for global shortcuts.)
  chrome.runtime.sendMessage({
    ...payload,
    ...getPanelNotificationTarget(targetContext)
  }).catch(() => {
    // The side panel may be closed. Storage is still the source of truth.
  });
}

function getPanelNotificationTarget(context: RuntimeMessage = {}): RuntimeMessage {
  const panelInstanceId = getPanelInstanceId(context);
  if (panelInstanceId) {
    const registered = sidePanelInstancesById[panelInstanceId];
    return {
      panelInstanceId,
      panelWindowId: Number.isInteger(context.panelWindowId)
        ? context.panelWindowId
        : registered?.windowId
    };
  }

  const windowId = resolvePanelWindowId(context);
  if (isConcreteWindowId(windowId)) {
    const registeredPanelId = sidePanelInstanceIdsByWindow[String(windowId)] || '';
    return registeredPanelId
      ? { panelInstanceId: registeredPanelId, panelWindowId: windowId }
      : { panelWindowId: windowId };
  }

  return {};
}

function isConcreteWindowId(windowId: unknown): windowId is number {
  // Concrete Window Id Check (Reject Chrome sentinel ids such as WINDOW_ID_CURRENT so untargeted iframe messages keep their legacy broadcast behavior instead of being filtered by every panel.)
  return typeof windowId === 'number' && Number.isInteger(windowId) && windowId >= 0;
}

function getPanelInstanceId(context: RuntimeMessage = {}): string {
  return typeof context.panelInstanceId === 'string' && context.panelInstanceId
    ? context.panelInstanceId
    : '';
}

function resolvePanelWindowId(context: RuntimeMessage = {}): number {
  if (Number.isInteger(context.panelWindowId)) return context.panelWindowId;
  if (Number.isInteger(context.windowId)) return context.windowId;
  const panelInstanceId = getPanelInstanceId(context);
  const registered = panelInstanceId ? sidePanelInstancesById[panelInstanceId] : null;
  return registered && isConcreteWindowId(registered.windowId)
    ? registered.windowId
    : chrome.windows.WINDOW_ID_CURRENT;
}

function forgetSidePanelInstance(panelInstanceId: unknown): void {
  // Side Panel Instance Cleanup (Remove a closing panel from both registry indexes so future worker notifications cannot target a stale instance.)
  const resolvedPanelInstanceId = getPanelInstanceId({ panelInstanceId });
  const registered = resolvedPanelInstanceId
    ? sidePanelInstancesById[resolvedPanelInstanceId]
    : null;
  if (registered?.windowId !== undefined) {
    delete sidePanelInstanceIdsByWindow[String(registered.windowId)];
  }
  if (resolvedPanelInstanceId) {
    delete sidePanelInstancesById[resolvedPanelInstanceId];
  }
}

function forgetSidePanelInstancesForWindow(windowId: number): void {
  // Window Registry Cleanup (Clear every panel route for a removed browser window before session state is marked closed.)
  const key = String(windowId);
  const panelInstanceId = sidePanelInstanceIdsByWindow[key];
  if (panelInstanceId) {
    delete sidePanelInstancesById[panelInstanceId];
  }
  delete sidePanelInstanceIdsByWindow[key];
}

function buildCapture({ text, title, url }: { text?: unknown; title?: unknown; url?: unknown }): CaptureRecord {
  return {
    id: crypto.randomUUID(),
    kind: 'note',
    text: compactText(text),
    title: compactText(title) || t('untitledPage'),
    url: typeof url === 'string' ? url : '',
    createdAt: new Date().toISOString()
  };
}

function normalizeTab(tab: ChromeTab | null | undefined): ChromeTab | null {
  if (!tab) return null;

  return {
    id: tab.id,
    title: compactText(tab.title) || t('untitledPage'),
    url: typeof tab.url === 'string' ? tab.url : '',
    favIconUrl: typeof tab.favIconUrl === 'string' ? tab.favIconUrl : ''
  };
}

function compactText(text: unknown): string {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function isScriptableUrl(url: unknown): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function normalizeWebUrl(value: unknown): string {
  // Worker URL Normalization Adapter (Keep existing message handlers stable while delegating web URL invariants to the shared Navigation Policy module.)
  return normalizeNavigationWebUrl(value);
}

function isConcreteTabId(tabId: unknown): tabId is number {
  // Concrete Tab Id Check (Accept only real Chrome tab ids before installing tab-scoped DNR rules, because null sentinel values are used while side windows are being created.)
  return typeof tabId === 'number' && Number.isInteger(tabId) && tabId >= 0;
}

function errorMessage(error: unknown): string {
  // Unknown Error Message (Convert thrown values from Chrome promises, fetch, and userland guards into serializable worker responses.)
  return error instanceof Error ? error.message : String(error || '');
}

function errorName(error: unknown): string {
  // Unknown Error Name (Preserve well-known error names such as AbortError while keeping non-Error thrown values safe.)
  return error instanceof Error ? error.name : '';
}
