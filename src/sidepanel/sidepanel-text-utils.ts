export function compactText(text: unknown): string {
  // Compact Display Text (Normalize repeated whitespace before titles, notes, and Bookmark fallbacks are projected into UI or persisted records.)
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export function normalizeComparableUrl(url: unknown): string {
  // Comparable URL Normalization (Drop fragment-only differences so Bookmark active state, notes, and icon cache lookups compare the same document URL.)
  try {
    const parsed = new URL(String(url || ''));
    parsed.hash = '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function buildFallbackFaviconUrl(url: unknown): string {
  // Fallback Favicon URL (Build an origin-relative favicon path for offline-safe Bookmark seeds and metadata failures.)
  try {
    return new URL('/favicon.ico', String(url || '')).href;
  } catch {
    return '';
  }
}

export function getBookmarkInitial(title: unknown): string {
  // Bookmark Initial Fallback (Provide a stable one-character icon fallback when no cached or remote favicon is available.)
  return compactText(title).slice(0, 1).toUpperCase() || '#';
}

export function getTopLevelHostLabel(url: unknown, fallback = ''): string {
  // Top-Level Host Label (Collapse subdomains to the registrable-looking host label used for loose favicon matching across restored pages.)
  try {
    const hostname = new URL(String(url || '')).hostname.replace(/^www\./i, '');
    const parts = hostname.split('.').filter(Boolean);
    if (parts.length <= 2) return hostname;

    const secondLevelSuffixes = new Set(['com.cn', 'net.cn', 'org.cn', 'gov.cn', 'co.jp', 'co.uk', 'com.au']);
    const suffix = parts.slice(-2).join('.');
    if (secondLevelSuffixes.has(suffix) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }

    return parts.slice(-2).join('.');
  } catch {
    return fallback;
  }
}
