import type { BookmarkDropPosition } from './sidepanel-bookmark-rail-drag-controller.ts';

type BookmarkOrderItem = {
  id?: string;
};

export function reorderBookmarkRailItems<TBookmark extends BookmarkOrderItem>(
  bookmarks: TBookmark[],
  draggedBookmarkId: string,
  targetBookmarkId: string,
  position: BookmarkDropPosition
): TBookmark[] | null {
  // Bookmark Rail Reorder Calculation (Move one Bookmark around an immutable copy so UI adapters can persist the result without owning index math.)
  const fromIndex = bookmarks.findIndex((bookmark) => bookmark.id === draggedBookmarkId);
  const targetIndex = bookmarks.findIndex((bookmark) => bookmark.id === targetBookmarkId);
  if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) return null;

  const nextBookmarks = [...bookmarks];
  const [draggedBookmark] = nextBookmarks.splice(fromIndex, 1);
  const targetIndexAfterRemoval = nextBookmarks.findIndex((bookmark) => bookmark.id === targetBookmarkId);
  const insertIndex = targetIndexAfterRemoval + (position === 'after' ? 1 : 0);
  nextBookmarks.splice(insertIndex, 0, draggedBookmark);

  return nextBookmarks;
}
