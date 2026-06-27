type BookmarkRecencyRecord = {
  id?: unknown;
  title?: unknown;
  createdAt?: unknown;
  lastOpenedAt?: unknown;
  sortIndex?: unknown;
};

/**
 * Projects the stored Bookmark collection into the bottom dock's recent-first
 * display order while preserving the original persisted/manual order array.
 */
export function sortBookmarksByRecent<TBookmark extends BookmarkRecencyRecord>(bookmarks: readonly TBookmark[]): TBookmark[] {
  return [...bookmarks].sort(compareBookmarksByRecent);
}

/**
 * Updates a single Bookmark entry with a fresh last-opened timestamp while
 * leaving the persisted array order intact for the full-bookmark dropdown.
 */
export function touchBookmarkLastOpened<TBookmark extends BookmarkRecencyRecord>(
  bookmarks: readonly TBookmark[],
  id: unknown,
  lastOpenedAt = new Date().toISOString()
): { bookmarks: TBookmark[]; touchedBookmark: TBookmark } | null {
  const existingIndex = bookmarks.findIndex((bookmark) => bookmark.id === id);
  if (existingIndex < 0) return null;

  const nextBookmarks = [...bookmarks];
  const touchedBookmark = {
    ...nextBookmarks[existingIndex],
    lastOpenedAt
  } as TBookmark;
  nextBookmarks[existingIndex] = touchedBookmark;

  return { bookmarks: nextBookmarks, touchedBookmark };
}

/**
 * Compares Bookmarks by the most recent explicit open timestamp, then by the
 * persisted rail index so never-opened Bookmarks keep the user's manual order.
 */
export function compareBookmarksByRecent(left: BookmarkRecencyRecord, right: BookmarkRecencyRecord): number {
  const recencyDelta = parseTimestamp(right.lastOpenedAt) - parseTimestamp(left.lastOpenedAt);
  if (recencyDelta !== 0) return recencyDelta;

  const sortIndexDelta = numberFromValue(left.sortIndex) - numberFromValue(right.sortIndex);
  if (sortIndexDelta !== 0) return sortIndexDelta;

  const createdAtDelta = parseTimestamp(left.createdAt) - parseTimestamp(right.createdAt);
  if (createdAtDelta !== 0) return createdAtDelta;

  return String(left.title || left.id || '').localeCompare(String(right.title || right.id || ''), undefined, {
    sensitivity: 'base'
  });
}

function parseTimestamp(value: unknown): number {
  if (typeof value !== 'string' || !value) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function numberFromValue(value: unknown): number {
  const parsed = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}
