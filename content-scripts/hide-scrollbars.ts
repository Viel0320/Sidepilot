// Content Script TypeScript Entrypoint (Keep iframe scrollbar styling and embedded-navigation bridging typed while Vite still emits the stable manifest script path.)
// Chrome Runtime Boundary (Declare the narrow content-script runtime surface locally so this migration does not add a new type dependency.)
type RuntimeResponse = {
  ok?: boolean;
  match?: unknown;
};
type AnchorLike = HTMLAnchorElement | HTMLAreaElement;
type ContentScriptChrome = {
  runtime: {
    id: string;
    sendMessage(message: Record<string, unknown>): Promise<RuntimeResponse>;
  };
};

(() => {
  const chromeRuntime = (globalThis as unknown as { chrome: ContentScriptChrome }).chrome.runtime;
  const extensionOrigin = `chrome-extension://${chromeRuntime.id}`;
  const styleId = 'sidepilot-hide-scrollbars';
  const sidePanelNavigationRequestType = 'REQUEST_SIDE_PANEL_FRAME_NAVIGATION';
  const sidePanelLocationReportType = 'SIDE_PANEL_FRAME_LOCATION_CHANGED';
  const sidePanelFrameHistoryCommandType = 'SIDEPILOT_SIDE_PANEL_FRAME_HISTORY_COMMAND';
  const navigationPolicyRequestType = 'MATCH_NAVIGATION_POLICY';
  const navigationPolicyModeOpenInMainWindow = 'openInMainWindow';
  const manualRedirectTextLimit = 3000;
  const manualRedirectLinkLimit = 5;
  const manualRedirectObserverTimeoutMs = 3000;
  const frameLocationPollIntervalMs = 500;
  const manualRedirectTextPattern = /\b(?:redirect|redirecting|forwarding|leaving|sending you to)\b|(?:重定向|跳转|正在前往|即将离开|继续访问)/i;
  type FrameHistoryDirection = 'back' | 'forward';
  let manualRedirectContinuationStarted = false;
  let lastReportedFrameLocation = '';
  const css = `
    html,
    body,
    * {
      -ms-overflow-style: none !important;
      scrollbar-width: none !important;
    }

    *::-webkit-scrollbar {
      width: 0 !important;
      height: 0 !important;
      display: none !important;
      background: transparent !important;
    }
  `;

  if (!hasSidePilotAncestor()) {
    return;
  }

  installEscapingLinkBridge();
  installManualRedirectContinuation();
  installDirectFrameLocationSync();
  installFrameHistoryControls();

  if (!installScrollbarStyle()) {
    const observer = new MutationObserver(() => {
      if (installScrollbarStyle()) {
        observer.disconnect();
      }
    });

    observer.observe(document, {
      childList: true,
      subtree: true
    });

    document.addEventListener('DOMContentLoaded', installScrollbarStyle, { once: true });
    document.addEventListener('readystatechange', installScrollbarStyle);
  }

  function installEscapingLinkBridge(): void {
    // Embedded navigation bridge: Route only target-escaping anchor navigation through the side panel after page scripts get a chance to cancel SPA or custom interactions.
    document.addEventListener('click', handleEscapingLinkClick);
  }

  function handleEscapingLinkClick(event: MouseEvent): void {
    if (!isPrimaryUnmodifiedClick(event)) return;

    const anchor = findClickedAnchor(event);
    if (!anchor) return;

    const navigationUrl = resolveWebHref(anchor);
    if (!navigationUrl || !shouldRouteAnchorThroughSidePanel(anchor, navigationUrl)) return;

    event.preventDefault();
    event.stopPropagation();
    requestSidePanelNavigation(navigationUrl);
  }

  function isPrimaryUnmodifiedClick(event: MouseEvent): boolean {
    // User intent guard: Let browser shortcuts keep their native meaning while only rerouting ordinary left-click navigation from embedded widgets.
    return event.isTrusted
      && !event.defaultPrevented
      && event.button === 0
      && !event.altKey
      && !event.ctrlKey
      && !event.metaKey
      && !event.shiftKey;
  }

  function findClickedAnchor(event: MouseEvent): AnchorLike | null {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    for (const node of path) {
      if (!(node instanceof Element)) continue;
      const anchor = node.matches('a[href], area[href]')
        ? node
        : node.closest('a[href], area[href]');
      if (isAnchorLike(anchor)) return anchor;
    }

    return event.target instanceof Element
      ? event.target.closest<AnchorLike>('a[href], area[href]')
      : null;
  }

  function shouldRouteAnchorThroughSidePanel(anchor: AnchorLike, navigationUrl: string): boolean {
    if (anchor.hasAttribute('download')) return false;
    if (isSameDocumentNavigation(navigationUrl)) return false;

    const target = getAnchorNavigationTarget(anchor);
    return ['_blank', '_parent', '_top'].includes(target);
  }

  function getAnchorNavigationTarget(anchor: AnchorLike): string {
    // Target escape detection: Only bridge links that would leave the current iframe, while ordinary links keep the browser's native in-frame navigation and redirect behavior.
    const explicitTarget = (anchor.getAttribute('target') || '').trim().toLowerCase();
    if (explicitTarget) return explicitTarget;

    const baseTarget = document.querySelector('base[target]')?.getAttribute('target') || '';
    return baseTarget.trim().toLowerCase();
  }

  function isSameDocumentNavigation(url: string): boolean {
    try {
      const parsedUrl = new URL(url);
      const currentUrl = new URL(window.location.href);
      if (parsedUrl.href === currentUrl.href) return true;

      parsedUrl.hash = '';
      currentUrl.hash = '';
      return parsedUrl.href === currentUrl.href && Boolean(new URL(url).hash);
    } catch {
      return false;
    }
  }

  function resolveWebHref(anchor: AnchorLike): string {
    try {
      const url = new URL(anchor.href, document.baseURI);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function requestSidePanelNavigation(url: string): void {
    chromeRuntime.sendMessage({
      type: sidePanelNavigationRequestType,
      url
    }).then((response: RuntimeResponse) => {
      if (!response?.ok) {
        fallbackToFrameNavigation(url);
      }
    }).catch(() => fallbackToFrameNavigation(url));
  }

  function fallbackToFrameNavigation(url: string): void {
    // Navigation fallback: If the extension context is unavailable, keep the click useful by navigating the current frame instead of leaving the user with a dead launcher item.
    window.location.assign(url);
  }

  async function installManualRedirectContinuation(): Promise<void> {
    if (!isDirectSidePilotFrame()) return;
    if (await isMainWindowPolicyUrl(window.location.href)) return;

    // Manual redirect continuation boundary: Follow a small redirect document's own continuation link only when the database policy has not marked the current site for main-window handling.
    runWhenDocumentReady(continueManualRedirectFromPage);

    const observerTarget = document.documentElement || document;
    const observer = new MutationObserver(() => {
      if (continueManualRedirectFromPage()) {
        observer.disconnect();
      }
    });
    observer.observe(observerTarget, {
      childList: true,
      subtree: true
    });
    window.setTimeout(() => observer.disconnect(), manualRedirectObserverTimeoutMs);
  }

  async function isMainWindowPolicyUrl(url: string): Promise<boolean> {
    try {
      const response = await chromeRuntime.sendMessage({
        type: navigationPolicyRequestType,
        url,
        mode: navigationPolicyModeOpenInMainWindow
      });
      return Boolean(response?.ok && response.match);
    } catch {
      return false;
    }
  }

  function runWhenDocumentReady(callback: () => boolean | void): void {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
    } else {
      window.queueMicrotask(callback);
    }
    window.addEventListener('load', callback, { once: true });
  }

  function continueManualRedirectFromPage(): boolean {
    if (manualRedirectContinuationStarted) return true;

    const targetUrl = findManualRedirectTarget();
    if (!targetUrl) return false;

    manualRedirectContinuationStarted = true;
    window.location.replace(targetUrl);
    return true;
  }

  function findManualRedirectTarget(): string {
    const metaRefreshTarget = findMetaRefreshRedirectTarget();
    if (
      metaRefreshTarget
      && isCrossOriginNavigation(metaRefreshTarget)
      && looksLikeScriptedParentRedirectDocument(metaRefreshTarget)
    ) {
      return metaRefreshTarget;
    }

    if (!looksLikeManualRedirectDocument()) return '';

    const candidates = getManualRedirectLinkCandidates();
    return candidates.length === 1 ? candidates[0] : '';
  }

  function findMetaRefreshRedirectTarget(): string {
    const refreshMetas = [
      ...Array.from(document.querySelectorAll('meta[http-equiv]')),
      ...Array.from(document.querySelectorAll('noscript')).flatMap(getNoscriptMetaElements)
    ];

    for (const meta of refreshMetas) {
      const httpEquiv = meta.getAttribute('http-equiv') || '';
      if (!/^refresh$/i.test(httpEquiv.trim())) continue;

      const targetUrl = parseMetaRefreshUrl(meta.getAttribute('content') || '');
      if (targetUrl && !isSameDocumentNavigation(targetUrl)) {
        return targetUrl;
      }
    }

    return '';
  }

  function getNoscriptMetaElements(noscript: HTMLElement): HTMLMetaElement[] {
    const template = document.createElement('template');
    template.innerHTML = noscript.innerHTML || '';
    return Array.from(template.content.querySelectorAll<HTMLMetaElement>('meta[http-equiv]'));
  }

  function parseMetaRefreshUrl(content: string): string {
    const match = String(content || '').match(/(?:^|;)\s*url\s*=\s*(.+)$/i);
    if (!match) return '';

    const rawUrl = match[1].trim().replace(/^["']|["']$/g, '');
    return resolveWebUrl(rawUrl);
  }

  function looksLikeScriptedParentRedirectDocument(targetUrl: string): boolean {
    const bodyText = document.body?.innerText?.trim() || '';
    const bodyElementCount = document.body?.querySelectorAll('*')?.length || 0;
    const scriptCount = document.scripts?.length || 0;
    const scriptText = Array.from(document.scripts)
      .map((script) => script.textContent || '')
      .join('\n')
      .slice(0, 8000);

    // Scripted parent redirect guard: Only replace broken parent-window handoff documents, while same-origin app bootstraps such as Gmail key pages keep their native script-driven flow.
    return bodyText.length <= 100
      && bodyElementCount <= 2
      && scriptCount <= 5
      && !document.querySelector('form, input:not([type="hidden"]), textarea, select')
      && /\bparent\b/.test(scriptText)
      && /\bwindow\b/.test(scriptText)
      && scriptText.includes(targetUrl);
  }

  function looksLikeManualRedirectDocument(): boolean {
    const bodyText = document.body?.innerText?.trim() || '';
    if (!bodyText || bodyText.length > manualRedirectTextLimit) return false;
    if (document.querySelector('form, input:not([type="hidden"]), textarea, select')) return false;

    const headingText = Array.from(document.querySelectorAll('title, h1, h2, h3'))
      .map((node) => node.textContent || '')
      .join('\n');
    const pageSignal = `${headingText}\n${bodyText.slice(0, 1000)}`;
    return manualRedirectTextPattern.test(pageSignal);
  }

  function getManualRedirectLinkCandidates(): string[] {
    const webLinks = Array.from(document.querySelectorAll<AnchorLike>('a[href], area[href]'))
      .map(resolveWebHref)
      .filter((url) => url && !isSameDocumentNavigation(url));
    if (webLinks.length > manualRedirectLinkLimit) return [];

    // Continuation link selection: A manual redirect hands off to a different origin, so only treat cross-origin links as candidates (the caller still requires exactly one). Same-origin links such as an ordinary "Continue" button stay under the browser's native in-frame navigation and are never auto-followed.
    return Array.from(new Set(webLinks.filter(isCrossOriginNavigation)));
  }

  function resolveWebUrl(value: string): string {
    try {
      const url = new URL(value, document.baseURI);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function isCrossOriginNavigation(url: string): boolean {
    try {
      return new URL(url).origin !== window.location.origin;
    } catch {
      return false;
    }
  }

  function installDirectFrameLocationSync(): void {
    if (!isDirectSidePilotFrame()) return;

    // Direct Frame Location Observer (Track browser-managed redirects, hash jumps, and SPA history mutations so main-window handoff uses the iframe's current full URL.)
    notifyDirectFrameLocation();
    window.addEventListener('hashchange', notifyDirectFrameLocation);
    window.addEventListener('popstate', notifyDirectFrameLocation);
    installHistoryStateLocationObserver();
    // Main World SPA Poll (Cover page-world history mutations that an isolated content-script History patch may not observe, while notifyDirectFrameLocation de-dupes unchanged URLs.)
    window.setInterval(notifyDirectFrameLocation, frameLocationPollIntervalMs);
  }

  /**
   * Installs direct-frame history controls so dedicated Back/Forward keys,
   * Alt+Arrow browser shortcuts, and mouse side buttons affect the embedded
   * page even when focus is inside the cross-origin iframe rather than the
   * extension side-panel document.
   */
  function installFrameHistoryControls(): void {
    if (!isDirectSidePilotFrame()) return;

    document.addEventListener('keydown', handleFrameHistoryKeyDown, true);
    document.addEventListener('mousedown', handleFrameHistoryMouseDown, true);
    document.addEventListener('mouseup', preventFrameHistoryMouseButtonDefault, true);
    document.addEventListener('auxclick', preventFrameHistoryMouseButtonDefault, true);
    window.addEventListener('message', handleFrameHistoryMessage);
  }

  /**
   * Converts browser-level keyboard navigation gestures into iframe history
   * traversal while ignoring synthetic events so host pages cannot ask the
   * extension content script to move the frame history on their behalf.
   */
  function handleFrameHistoryKeyDown(event: KeyboardEvent): void {
    if (!event.isTrusted || event.defaultPrevented || event.repeat) return;

    const direction = getFrameHistoryKeyboardDirection(event);
    if (!direction) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    traverseFrameHistory(direction);
  }

  /**
   * Handles the mouse Back/Forward buttons at mousedown time because Chrome can
   * otherwise consume those hardware buttons before auxclick fires in embedded
   * browsing surfaces.
   */
  function handleFrameHistoryMouseDown(event: MouseEvent): void {
    if (!event.isTrusted || event.defaultPrevented) return;

    const direction = getFrameHistoryMouseButtonDirection(event);
    if (!direction) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    traverseFrameHistory(direction);
  }

  /**
   * Suppresses follow-up mouse events for hardware Back/Forward buttons after
   * mousedown has already performed the history traversal, preventing the host
   * page or browser default action from running a second navigation.
   */
  function preventFrameHistoryMouseButtonDefault(event: MouseEvent): void {
    if (!event.isTrusted) return;

    const direction = getFrameHistoryMouseButtonDirection(event);
    if (!direction) return;

    event.preventDefault();
    event.stopImmediatePropagation();
  }

  /**
   * Receives shell-level history requests from the SidePilot extension page and
   * performs them inside the iframe, which is the only context allowed to touch
   * the cross-origin frame's own session history.
   */
  function handleFrameHistoryMessage(event: MessageEvent): void {
    if (event.origin !== extensionOrigin || event.source !== window.parent) return;

    const direction = getFrameHistoryMessageDirection(event.data);
    if (!direction) return;

    traverseFrameHistory(direction);
  }

  /**
   * Maps keyboard Back/Forward affordances to a narrow direction type so the
   * traversal path does not need to know about browser-specific key names.
   */
  function getFrameHistoryKeyboardDirection(event: KeyboardEvent): FrameHistoryDirection | null {
    if (event.key === 'BrowserBack' || event.code === 'BrowserBack') return 'back';
    if (event.key === 'BrowserForward' || event.code === 'BrowserForward') return 'forward';
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === 'ArrowLeft') return 'back';
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === 'ArrowRight') return 'forward';
    return null;
  }

  /**
   * Maps standard extended mouse buttons to browser history directions without
   * leaking raw button numbers into the rest of the frame-history bridge.
   */
  function getFrameHistoryMouseButtonDirection(event: MouseEvent): FrameHistoryDirection | null {
    if (event.button === 3) return 'back';
    if (event.button === 4) return 'forward';
    return null;
  }

  /**
   * Validates SidePilot's frame-history command payload before it can trigger a
   * browser history traversal from a window message.
   */
  function getFrameHistoryMessageDirection(value: unknown): FrameHistoryDirection | null {
    if (!value || typeof value !== 'object') return null;

    const message = value as { type?: unknown; direction?: unknown };
    if (message.type !== sidePanelFrameHistoryCommandType) return null;
    if (message.direction === 'back' || message.direction === 'forward') return message.direction;
    return null;
  }

  /**
   * Performs the actual iframe-local history movement while keeping the caller
   * resilient to pages that block or replace History methods during startup.
   */
  function traverseFrameHistory(direction: FrameHistoryDirection): void {
    try {
      if (direction === 'back') {
        history.back();
      } else {
        history.forward();
      }
    } catch {
      // History traversal failure is non-fatal; the user can continue browsing the current frame.
    }
  }

  function installHistoryStateLocationObserver(): void {
    // SPA History Location Observer (Patch same-document navigation APIs because pushState and replaceState do not fire popstate immediately.)
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function sidePilotPushState(...args: Parameters<History['pushState']>): void {
      originalPushState.apply(history, args);
      queueDirectFrameLocationReport();
    };

    history.replaceState = function sidePilotReplaceState(...args: Parameters<History['replaceState']>): void {
      originalReplaceState.apply(history, args);
      queueDirectFrameLocationReport();
    };
  }

  function queueDirectFrameLocationReport(): void {
    // Deferred Location Report (Wait until History has committed the URL before sending the updated iframe address to the Side Panel.)
    window.queueMicrotask(notifyDirectFrameLocation);
  }

  function notifyDirectFrameLocation(): void {
    if (!isDirectSidePilotFrame()) return;

    const url = window.location.href;
    if (url === lastReportedFrameLocation) return;
    lastReportedFrameLocation = url;

    // Direct Frame Location Sync (Let the iframe perform native navigation, then report the loaded URL so the side-panel chrome can keep its address state current.)
    chromeRuntime.sendMessage({
      type: sidePanelLocationReportType,
      url
    }).catch(() => { });
  }

  function isDirectSidePilotFrame(): boolean {
    try {
      const ancestorOrigins = window.location.ancestorOrigins;
      const parentOrigin = ancestorOrigins?.[0] || ancestorOrigins?.item?.(0) || '';
      return parentOrigin === extensionOrigin;
    } catch {
      return false;
    }
  }

  function hasSidePilotAncestor(): boolean {
    try {
      if (window.top === window) {
        return false;
      }
    } catch {
      // Cross-origin frame trees can throw in rare cases; fall through to origin checks.
    }

    try {
      const ancestorOrigins = window.location.ancestorOrigins;
      if (ancestorOrigins && Array.from(ancestorOrigins).includes(extensionOrigin)) {
        return true;
      }
    } catch {
      // Some browsers expose ancestor origins defensively.
    }

    try {
      return document.referrer.startsWith(`${extensionOrigin}/`);
    } catch {
      return false;
    }
  }

  function installScrollbarStyle(): boolean {
    if (document.getElementById(styleId)) {
      return true;
    }

    const parent = document.head || document.documentElement;
    if (!parent) {
      return false;
    }

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = css;
    parent.append(style);
    return true;
  }

  function isAnchorLike(value: Element | null): value is AnchorLike {
    // Anchor Element Guard (Narrow delegated click targets before reading href, target, or download attributes.)
    return value instanceof HTMLAnchorElement || value instanceof HTMLAreaElement;
  }
})();
