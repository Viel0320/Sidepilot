export const BOOKMARK_OPEN_MODE_SIDE_PANEL = 'sidePanel';
export const NAVIGATION_POLICY_MODE_NO_SW_RELOAD = 'noSwReload';
export const NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW = 'openInMainWindow';
export const NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW = 'openInSideWindow';

// Navigation Policy Type Boundary (Capture the persisted Bookmark Open Mode vocabulary and derived rule shapes so domain callers can share one typed contract during the TypeScript migration.)
export type BookmarkOpenMode =
  | typeof BOOKMARK_OPEN_MODE_SIDE_PANEL
  | typeof NAVIGATION_POLICY_MODE_NO_SW_RELOAD
  | typeof NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW
  | typeof NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW;

export type NavigationPolicyRuleMode = Exclude<BookmarkOpenMode, typeof BOOKMARK_OPEN_MODE_SIDE_PANEL>;

export type ExternalOpenMode =
  | typeof NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW
  | typeof NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW;

export type WebUrlValidationMessages = {
  empty?: string;
  tooLong?: string;
  invalid?: string;
  protocol?: string;
  hostname?: string;
  credentials?: string;
};

export type WebUrlNormalizationOptions = {
  addDefaultScheme?: boolean;
  emptyMessage?: string;
  invalidMessage?: string;
  protocolMessage?: string;
  hostnameMessage?: string;
  credentialsMessage?: string;
};

export type WebUrlValidationResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export type BookmarkNavigationSource = {
  id?: string;
  url?: string;
  openMode?: unknown;
};

export type NavigationPolicyRule = {
  id?: string;
  domain: string;
  mode: NavigationPolicyRuleMode;
};

// Navigation Policy Mode Set (Define the persisted rule modes once so Side Panel and worker adapters cannot drift on allowed Bookmark Open Mode values.)
export const NAVIGATION_POLICY_RULE_MODES = new Set<NavigationPolicyRuleMode>([
  NAVIGATION_POLICY_MODE_NO_SW_RELOAD,
  NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW,
  NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW
]);

// Bookmark Open Mode Set (Include the default in-panel mode plus rule-backed modes so storage normalization has a single source of truth.)
export const BOOKMARK_OPEN_MODES = new Set<BookmarkOpenMode>([
  BOOKMARK_OPEN_MODE_SIDE_PANEL,
  ...NAVIGATION_POLICY_RULE_MODES
]);

// External Launch Mode Set (Identify modes that leave the Side Panel Viewer without exposing that detail to callers.)
const EXTERNAL_OPEN_MODES = new Set<ExternalOpenMode>([
  NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW,
  NAVIGATION_POLICY_MODE_OPEN_IN_SIDE_WINDOW
]);

export function normalizeWebUrl(value: unknown, options: WebUrlNormalizationOptions = {}): string {
  // Web URL Normalization (Enforce the shared http/https URL invariants before adapters hand a URL to Chrome APIs or iframe loading.)
  const rawUrl = String(value || '').trim();
  if (!rawUrl) {
    throw new Error(options.emptyMessage || 'Link cannot be empty.');
  }

  const candidate = options.addDefaultScheme
    ? addDefaultScheme(rawUrl)
    : rawUrl;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(options.invalidMessage || 'Link format is invalid.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(options.protocolMessage || 'Only http and https links are supported.');
  }

  if (!parsed.hostname) {
    throw new Error(options.hostnameMessage || 'Link is missing a valid hostname.');
  }

  if (parsed.username || parsed.password) {
    throw new Error(options.credentialsMessage || 'Links containing a username or password are not supported.');
  }

  return parsed.href;
}

export function validateWebUrl(value: unknown, messages: WebUrlValidationMessages = {}): WebUrlValidationResult {
  // User Input Validation (Preserve Side Panel paste/drop cleanup while returning message keys supplied by the localized adapter.)
  const rawCandidate = String(value || '').trim();
  if (!rawCandidate) {
    return { ok: false, reason: messages.empty || 'Link cannot be empty.' };
  }

  const singleLineCandidate = rawCandidate.split(/\s+/)[0] || '';
  const strippedCandidate = singleLineCandidate.replace(/^[<"'(\[]+|[>"')\],;]+$/g, '');
  const candidate = addDefaultScheme(strippedCandidate);
  if (candidate.length > 4096) {
    return { ok: false, reason: messages.tooLong || 'Link is too long.' };
  }

  try {
    return {
      ok: true,
      url: normalizeWebUrl(candidate, {
        invalidMessage: messages.invalid,
        protocolMessage: messages.protocol,
        hostnameMessage: messages.hostname,
        credentialsMessage: messages.credentials
      })
    };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

export function addDefaultScheme(value: string): string {
  // Bare Host Scheme Default (Treat likely hostnames as HTTPS while preserving explicit schemes for validation to reject or accept.)
  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  if (looksLikeHostname(value)) {
    return `https://${value}`;
  }

  if (/^[a-z][a-z\d+.-]*:/i.test(value)) {
    return value;
  }

  return value;
}

export function getNormalizedHostname(value: unknown): string {
  // Hostname Normalization (Create comparable host keys by stripping wildcard and www prefixes from URLs or domain-like user input.)
  const rawValue = String(value || '').trim().toLowerCase();
  if (!rawValue) return '';

  try {
    const parsed = new URL(addDefaultScheme(rawValue.replace(/^\*\./, '')));
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    const hostCandidate = rawValue
      .replace(/^\*\./, '')
      .replace(/^www\./, '')
      .split(/[/?#]/)[0]
      ?.split('@')
      .pop()
      ?.split(':')[0];
    return hostCandidate || '';
  }
}

export function hostCoveredBy(targetHost: unknown, baseHost: unknown): boolean {
  // Domain Coverage Check (Allow a Bookmark host to match itself and its subdomains without broad substring matching.)
  const normalizedTargetHost = String(targetHost || '');
  const normalizedBaseHost = String(baseHost || '');
  return Boolean(
    normalizedTargetHost
      && normalizedBaseHost
      && (normalizedTargetHost === normalizedBaseHost || normalizedTargetHost.endsWith(`.${normalizedBaseHost}`))
  );
}

export function normalizeBookmarkOpenMode(value: unknown): BookmarkOpenMode {
  // Bookmark Open Mode Normalization (Fall back to the Side Panel Viewer whenever persisted data contains an unknown mode.)
  return BOOKMARK_OPEN_MODES.has(value as BookmarkOpenMode) ? value as BookmarkOpenMode : BOOKMARK_OPEN_MODE_SIDE_PANEL;
}

export function resolveBookmarkOpenMode(url: unknown, bookmarks: BookmarkNavigationSource[] = []): BookmarkOpenMode {
  // Bookmark Open Mode Resolution (Centralize host coverage and rail-order precedence so every adapter applies the same Navigation Policy.)
  const targetHost = getNormalizedHostname(url);
  if (!targetHost) return BOOKMARK_OPEN_MODE_SIDE_PANEL;

  const ruled = bookmarks.find((bookmark) => {
    const openMode = normalizeBookmarkOpenMode(bookmark?.openMode);
    return openMode !== BOOKMARK_OPEN_MODE_SIDE_PANEL
      && hostCoveredBy(targetHost, getNormalizedHostname(bookmark?.url));
  });

  return normalizeBookmarkOpenMode(ruled?.openMode);
}

export function getExternalOpenMode(url: unknown, bookmarks: BookmarkNavigationSource[] = []): ExternalOpenMode | null {
  // External Mode Resolution (Return the specific outside target so callers can choose main-window or Side Window adapters.)
  const openMode = resolveBookmarkOpenMode(url, bookmarks);
  return EXTERNAL_OPEN_MODES.has(openMode as ExternalOpenMode) ? openMode as ExternalOpenMode : null;
}

export function shouldOpenOutsideSidePanel(url: unknown, bookmarks: BookmarkNavigationSource[] = []): boolean {
  // Outside Launch Predicate (Hide the mode-set detail behind a boolean for call sites that only need to branch away from the iframe.)
  return Boolean(getExternalOpenMode(url, bookmarks));
}

export function shouldBypassServiceWorker(url: unknown, bookmarks: BookmarkNavigationSource[] = []): boolean {
  // No-SW Reload Predicate (Keep service-worker bypass decisions tied to the same Bookmark Open Mode resolution as launch decisions.)
  return resolveBookmarkOpenMode(url, bookmarks) === NAVIGATION_POLICY_MODE_NO_SW_RELOAD;
}

export function projectBookmarkToNavigationRule(bookmark: BookmarkNavigationSource | null | undefined): NavigationPolicyRule | null {
  // Bookmark Rule Projection (Expose a compact derived record for worker/content-script policy lookup without reviving the old siteblacklist source model.)
  const mode = normalizeBookmarkOpenMode(bookmark?.openMode);
  if (!NAVIGATION_POLICY_RULE_MODES.has(mode as NavigationPolicyRuleMode)) return null;

  const domain = getNormalizedHostname(bookmark?.url);
  if (!domain) return null;

  return {
    id: bookmark?.id,
    domain,
    mode: mode as NavigationPolicyRuleMode
  };
}

export function findMatchingNavigationRule(
  url: unknown,
  rules: NavigationPolicyRule[] = [],
  mode: unknown = NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW
): NavigationPolicyRule | null {
  // Navigation Rule Match (Apply the same host coverage semantics to derived policy records that resolveBookmarkOpenMode applies to Bookmarks.)
  const policyMode = NAVIGATION_POLICY_RULE_MODES.has(mode as NavigationPolicyRuleMode)
    ? mode as NavigationPolicyRuleMode
    : NAVIGATION_POLICY_MODE_OPEN_IN_MAIN_WINDOW;
  const hostname = getNormalizedHostname(url);
  if (!hostname) return null;

  return rules.find((item) => (
    item?.mode === policyMode
    && hostCoveredBy(hostname, item.domain)
  )) || null;
}

function looksLikeHostname(value: string): boolean {
  // Host-Like Input Detection (Recognize common bare domains, localhost, and IPv4 inputs before URL parsing requires a scheme.)
  if (/^localhost(?::\d+)?(?:\/|$)/i.test(value)) return true;
  if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/|$)/.test(value)) return true;
  return /^[a-z\d-]+(?:\.[a-z\d-]+)+(?:\:\d+)?(?:[/?#]|$)/i.test(value);
}
