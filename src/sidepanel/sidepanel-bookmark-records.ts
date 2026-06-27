import { normalizeBookmarkOpenMode } from '../domain/navigation-policy.ts';
import {
  buildFallbackFaviconUrl,
  compactText
} from './sidepanel-text-utils.ts';

export type BookmarkRecord = {
  id: string;
  title: string;
  url: string;
  faviconUrl: string;
  openMode: string;
  uaMode: string;
  createdAt: string;
  lastOpenedAt: string;
  [key: string]: unknown;
};

type BookmarkMeta = {
  title?: unknown;
  url?: unknown;
  faviconUrl?: unknown;
};

type BuildBookmarkRecordInput = {
  id: string;
  name?: string;
  url: string;
  openMode?: unknown;
  uaMode?: unknown;
  meta?: BookmarkMeta;
  createdAt: string;
  lastOpenedAt?: unknown;
};

/**
 * Builds a normalized Bookmark record from dialog input plus optional metadata
 * without inheriting unrelated worker payload fields into durable storage.
 */
export function buildBookmarkRecord({
  id,
  name = '',
  url,
  openMode,
  uaMode,
  meta = {},
  createdAt,
  lastOpenedAt
}: BuildBookmarkRecordInput): BookmarkRecord {
  const normalizedUrl = stringFromValue(meta.url) || url;
  return {
    id,
    title: compactText(name || stringFromValue(meta.title) || new URL(normalizedUrl).hostname),
    url: normalizedUrl,
    faviconUrl: stringFromValue(meta.faviconUrl) || buildFallbackFaviconUrl(normalizedUrl),
    openMode: normalizeBookmarkOpenMode(openMode),
    uaMode: stringFromValue(uaMode) === 'desktop' ? 'desktop' : 'mobile',
    createdAt,
    lastOpenedAt: stringFromValue(lastOpenedAt)
  };
}

export function applySavedBookmark(
  bookmarks: BookmarkRecord[],
  bookmark: BookmarkRecord
): { bookmarks: BookmarkRecord[]; savedBookmark: BookmarkRecord } {
  // Bookmark Save Merge (Replace an existing URL entry while preserving its identity, or add a new Bookmark at the front of the rail.)
  const existingIndex = bookmarks.findIndex((item) => item.url === bookmark.url);
  const nextBookmarks = [...bookmarks];
  let savedBookmark = bookmark;

  if (existingIndex >= 0) {
    savedBookmark = {
      ...nextBookmarks[existingIndex],
      ...bookmark,
      id: nextBookmarks[existingIndex].id,
      lastOpenedAt: stringFromValue(nextBookmarks[existingIndex].lastOpenedAt) || stringFromValue(bookmark.lastOpenedAt)
    };
    nextBookmarks[existingIndex] = savedBookmark;
  } else {
    nextBookmarks.unshift(bookmark);
  }

  return { bookmarks: nextBookmarks, savedBookmark };
}

export function applyUpdatedBookmark(
  bookmarks: BookmarkRecord[],
  id: string,
  bookmark: BookmarkRecord
): { bookmarks: BookmarkRecord[]; previousBookmark: BookmarkRecord; savedBookmark: BookmarkRecord } | null {
  // Bookmark Update Merge (Apply edits by id while preserving creation time and returning the previous record for icon-cache cleanup decisions.)
  const existingIndex = bookmarks.findIndex((item) => item.id === id);
  if (existingIndex < 0) return null;

  const previousBookmark = bookmarks[existingIndex];
  const savedBookmark = {
    ...previousBookmark,
    ...bookmark,
    id,
    createdAt: previousBookmark.createdAt || bookmark.createdAt,
    lastOpenedAt: stringFromValue(previousBookmark.lastOpenedAt) || stringFromValue(bookmark.lastOpenedAt)
  };
  const nextBookmarks = [...bookmarks];
  nextBookmarks[existingIndex] = savedBookmark;

  return {
    bookmarks: nextBookmarks,
    previousBookmark,
    savedBookmark
  };
}

export function removeBookmarkById(
  bookmarks: BookmarkRecord[],
  id: string
): { bookmarks: BookmarkRecord[]; removedBookmark: BookmarkRecord | null } {
  // Bookmark Remove Projection (Return the filtered rail and removed record together so persistence and icon cleanup can stay coordinated.)
  const removedBookmark = bookmarks.find((item) => item.id === id) || null;
  return {
    bookmarks: bookmarks.filter((bookmark) => bookmark.id !== id),
    removedBookmark
  };
}

function stringFromValue(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}
