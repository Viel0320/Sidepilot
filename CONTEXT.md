# SidePilot Context

## Domain Vocabulary

### Bookmark

A user-owned launcher for a web page. A Bookmark stores the page URL, display metadata, rail order, and the Open Mode that controls how matching pages should launch.

### Open Mode

A persisted navigation preference carried by a Bookmark. `sidePanel` keeps matching pages inside the Side Panel Viewer, `noSwReload` reloads the page after clearing its service worker state, `openInMainWindow` opens matching pages in a regular browser tab, and `openInSideWindow` opens matching pages in a companion popup window.

### Side Panel Viewer

The iframe-based reading surface inside the Chrome side panel. It prepares pages through the background worker before loading them so frame headers, User-Agent behavior, and service-worker handling can be adjusted.

### Side Window

A first-party popup window used for sites that do not behave reliably inside the Side Panel Viewer, especially login-heavy pages that depend on normal cookies or service workers.

### Navigation Policy

The domain rule that decides how a URL should be interpreted and launched. It normalizes web URLs, derives host coverage, resolves Bookmark Open Mode, and tells adapters whether a URL stays in the Side Panel Viewer or leaves through the main window or Side Window.

### App State

Durable SidePilot state stored in IndexedDB, including Bookmarks, notes, page state, icon blobs, and legacy migration markers.

### App State Sync

The cross-panel invalidation channel for SidePilot state. It publishes domain events such as Bookmark, Note, Page State, Capture, and Icon changes, while IndexedDB remains the durable source of truth.

### Persisted State Facade

The Side Panel boundary for loading and saving normalized App State. It owns record shape, rail ordering, capture recency ordering, note record projection, page-state merge behavior, and post-write domain invalidations.

### Bookmark Icon Cache

The Side Panel boundary for favicon blobs and session object URLs. It owns favicon cache keys, IndexedDB icon records, background fetch dedupe, failed-fetch suppression, legacy data URL import, and object URL teardown.

### DNR Rule Builder

The pure rule-construction module for Chrome declarativeNetRequest session rules. It owns rule IDs, frame compatibility headers, mobile User-Agent headers, service-worker block rules, and diagnostic summaries, while the worker remains the adapter that installs, retries, and clears those rules through Chrome APIs.

### Side Panel Rule Lease

A per-panel, per-window, or per-origin allocation of host-specific DNR rule IDs. Leases let shared frame/mobile rules refresh globally while host-specific frame fallback and No SW block rules are removed only for the caller that owns them.

### Runtime Client

The Side Panel adapter for Chrome runtime messages. It attaches panel identity to worker requests, converts failed worker responses into UI errors, and filters targeted worker events so one panel instance does not consume another panel's response.

## Architecture Notes

### Adapter Boundaries

`sidepanel.js` should remain a DOM and interaction adapter. It may coordinate UI state, rendering, migration orchestration, and user events, but durable state shape, cross-panel sync, runtime message envelopes, favicon cache lifecycle, and navigation policy decisions belong to their dedicated modules.

`service-worker.js` should remain a Chrome runtime adapter. Message family classification, DNR rule construction, navigation policy, and Side Panel rule lease allocation should stay outside the worker file.

### Build Boundary

The source tree is packaged through Vite. Chrome should load `dist/`, not the repository root. TypeScript currently protects reusable modules under `src/domain/`, `src/sidepanel/`, and `src/worker/`, while the large JavaScript adapters import those `.ts` boundary sources directly through Vite.
