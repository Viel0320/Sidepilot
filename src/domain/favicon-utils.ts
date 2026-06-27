const SUPPORTED_IMAGE_CONTENT_TYPE_PATTERN = /^image\/(?:png|jpe?g|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|avif|bmp)\b/i;
const ICON_LIKE_BINARY_CONTENT_TYPE_PATTERN = /^(?:application|binary)\/octet-stream\b/i;
const FAVICON_FILE_EXTENSION_PATTERN = /\.(?:ico|png|jpe?g|gif|webp|svg|avif|bmp)(?:[?#]|$)/i;

// Favicon Parser Type Boundary (Keep the service-worker-safe attribute parser typed without depending on DOMParser or document-only APIs.)
type HtmlAttributeMap = Record<string, string>;

export function extractFaviconCandidates(html: string, pageUrl: string): string[] {
  // Favicon Candidate Extraction (Collect every declared icon before the default /favicon.ico fallback so redirected or CDN-hosted icons can be probed in order.) Duplicate URLs are removed after absolute URL resolution.
  const candidates: string[] = [];
  const seen = new Set<string>();

  for (const href of findFaviconHrefs(html)) {
    addResolvedFaviconCandidate(candidates, seen, href, pageUrl);
  }
  addResolvedFaviconCandidate(candidates, seen, '/favicon.ico', pageUrl);

  return candidates;
}

export function resolveFaviconUrl(html: string, pageUrl: string): string {
  // Favicon URL Fallback (Return the first syntactically valid favicon candidate without network probing for offline-safe bookmark fallback paths.)
  return extractFaviconCandidates(html, pageUrl)[0] || '';
}

export function isSupportedBookmarkIconType(contentType: string): boolean {
  // Strict Icon MIME Check (Accept only explicit browser-renderable image types when there is no trusted response URL to justify a generic binary MIME type.)
  return SUPPORTED_IMAGE_CONTENT_TYPE_PATTERN.test(contentType || '');
}

export function isSupportedFaviconResponse(contentType: string, responseUrl: string): boolean {
  // Redirected Favicon Response Check (Accept normal image MIME types, and tolerate octet-stream only when the final redirected URL still looks like an image file.) This covers common CDN/favicon redirects without caching HTML error pages.
  return isSupportedBookmarkIconType(contentType)
    || (ICON_LIKE_BINARY_CONTENT_TYPE_PATTERN.test(contentType || '') && hasFaviconFileExtension(responseUrl));
}

function findFaviconHrefs(html: string): string[] {
  // Link Tag Scan (Use a small attribute parser instead of DOMParser so the service worker can inspect remote HTML without a document context.)
  if (!html) return [];

  const hrefs: string[] = [];
  const linkPattern = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = linkPattern.exec(html))) {
    const attributes = parseHtmlAttributes(match[0]);
    if (!isFaviconRel(attributes.rel)) continue;
    if (attributes.href) {
      hrefs.push(attributes.href);
    }
  }

  return hrefs;
}

function parseHtmlAttributes(tag: string): HtmlAttributeMap {
  // HTML Attribute Parser (Support quoted and unquoted link attributes because favicon tags in the wild are often not perfectly serialized.)
  const attributes: HtmlAttributeMap = {};
  const attributePattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = attributePattern.exec(tag))) {
    const name = match[1].toLowerCase();
    if (name === 'link') continue;
    attributes[name] = decodeHtmlAttribute(match[2] ?? match[3] ?? match[4] ?? '');
  }

  return attributes;
}

function decodeHtmlAttribute(value: string): string {
  // HTML Attribute Entity Decode (Normalize common entities before URL resolution so query-string separators such as &amp; survive favicon redirects.)
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function isFaviconRel(rel: string): boolean {
  // Favicon Rel Match (Accept multi-token rel values that include icon variants while ignoring preload-only link tags.)
  return String(rel || '')
    .toLowerCase()
    .split(/\s+/)
    .some((token) => ['icon', 'shortcut', 'apple-touch-icon', 'mask-icon'].includes(token));
}

function addResolvedFaviconCandidate(candidates: string[], seen: Set<string>, href: string, pageUrl: string): void {
  // Favicon Candidate Dedupe (Resolve relative favicon paths against the page URL and keep the first unique absolute URL.)
  try {
    const resolved = new URL(href, pageUrl).href;
    if (!seen.has(resolved)) {
      seen.add(resolved);
      candidates.push(resolved);
    }
  } catch {
    // Invalid Favicon Candidate Skip (Ignore malformed favicon href values instead of failing bookmark metadata fetch.)
  }
}

function hasFaviconFileExtension(responseUrl: string): boolean {
  // Favicon Extension Fallback (Use the redirected response URL as a weak signal only for generic binary MIME responses.)
  try {
    return FAVICON_FILE_EXTENSION_PATTERN.test(new URL(responseUrl).pathname);
  } catch {
    return FAVICON_FILE_EXTENSION_PATTERN.test(responseUrl || '');
  }
}
