import {
  getExternalOpenMode as resolveExternalOpenMode,
  getNormalizedHostname,
  hostCoveredBy,
  resolveBookmarkOpenMode,
  shouldBypassServiceWorker,
  shouldOpenOutsideSidePanel as resolveShouldOpenOutsideSidePanel,
  type BookmarkNavigationSource
} from '../domain/navigation-policy.ts';

type SidePanelNavigationPolicyAdapterOptions = {
  getBookmarks: () => BookmarkNavigationSource[];
  getViewerUrl: () => string;
};

type ReapplyOptions = {
  affectedRecord?: BookmarkNavigationSource | null;
  previousPolicySignature?: unknown;
};

export function createSidePanelNavigationPolicyAdapter({
  getBookmarks,
  getViewerUrl
}: SidePanelNavigationPolicyAdapterOptions) {
  // Side Panel Navigation Policy Adapter (Bind pure Bookmark navigation policy rules to the current Side Panel state without leaving policy-diff logic inside the UI adapter.)
  return {
    hasServiceWorkerBypassPolicy,
    getExternalOpenMode,
    shouldOpenOutsideSidePanel,
    shouldReapplyForCurrentViewer,
    getPolicySignature,
    doesBookmarkMatchUrl
  };

  function hasServiceWorkerBypassPolicy(url: unknown): boolean {
    // Service Worker Bypass Lookup (Resolve No-SW reload decisions against the current Bookmark rail state.)
    return shouldBypassServiceWorker(url, getBookmarks());
  }

  function getExternalOpenMode(url: unknown) {
    // External Open Mode Lookup (Resolve whether the current Bookmark policy sends a URL to the main window or Side Window.)
    return resolveExternalOpenMode(url, getBookmarks());
  }

  function shouldOpenOutsideSidePanel(url: unknown): boolean {
    // Outside Viewer Predicate (Hide Bookmark rule traversal behind a Side Panel state adapter for viewer launch call sites.)
    return resolveShouldOpenOutsideSidePanel(url, getBookmarks());
  }

  function shouldReapplyForCurrentViewer({ affectedRecord, previousPolicySignature }: ReapplyOptions = {}): boolean {
    // Current Viewer Reapply Decision (Reload only when the visible URL is affected by a local Bookmark mutation or cross-panel policy signature change.)
    const viewerUrl = getViewerUrl();
    if (!viewerUrl) return false;

    if (affectedRecord) {
      return doesBookmarkMatchUrl(affectedRecord, viewerUrl);
    }

    if (previousPolicySignature !== undefined) {
      return previousPolicySignature !== getPolicySignature(viewerUrl);
    }

    return true;
  }

  function getPolicySignature(url: unknown) {
    // Effective Policy Signature (Use the Bookmark openMode actually controlling this URL so broadcast refreshes can avoid unnecessary viewer reloads.)
    return resolveBookmarkOpenMode(url, getBookmarks());
  }

  function doesBookmarkMatchUrl(bookmark: BookmarkNavigationSource | null | undefined, url: unknown): boolean {
    // Affected Bookmark Host Match (Use the same host coverage semantics as Navigation Policy lookup to decide whether one Bookmark can affect one URL.)
    if (!bookmark) return false;
    return hostCoveredBy(getNormalizedHostname(url), getNormalizedHostname(bookmark.url));
  }
}
