type BookmarkRailDragControllerOptions = {
  railList: HTMLElement;
  reorderBookmarks: (draggedBookmarkId: string, targetBookmarkId: string, position: BookmarkDropPosition) => Promise<void>;
};

export type BookmarkDropPosition = 'before' | 'after';

export function createSidePanelBookmarkRailDragController({
  railList,
  reorderBookmarks
}: BookmarkRailDragControllerOptions) {
  // Side Panel Bookmark Rail Drag Controller (Own drag state, drop-target styling, pointer position classification, and reorder dispatch outside the large UI adapter.)
  let draggedBookmarkId = '';

  return {
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    getDropPosition,
    clearDropState
  };

  function handleDragStart(event: DragEvent, bookmarkId: string): void {
    // Bookmark Drag Start (Record the active Bookmark id and configure native drag data so later drops still work when browser drag state is the only source.)
    draggedBookmarkId = bookmarkId;
    (event.currentTarget as HTMLElement | null)?.classList.add('is-dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', bookmarkId);
    }
  }

  function handleDragEnd(): void {
    // Bookmark Drag End (Clear both controller-owned drag state and any rail item styling left by hover transitions.)
    draggedBookmarkId = '';
    clearDropState();
  }

  function handleDragOver(event: DragEvent): void {
    const targetItem = getTargetItem(event.target);
    if (!targetItem) return;
    if (!draggedBookmarkId || targetItem.dataset.bookmarkId === draggedBookmarkId) return;

    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    updateDropTarget(targetItem, event.clientX);
  }

  function handleDragLeave(event: DragEvent): void {
    // Bookmark Drag Leave (Reset drop styling only after the pointer leaves the whole rail, not when it moves between child nodes.)
    if (event.relatedTarget instanceof Node && railList.contains(event.relatedTarget)) return;
    clearDropState();
  }

  async function handleDrop(event: DragEvent): Promise<void> {
    const targetItem = getTargetItem(event.target);
    if (!targetItem) return;

    event.preventDefault();
    const droppedBookmarkId = draggedBookmarkId || event.dataTransfer?.getData('text/plain') || '';
    const targetBookmarkId = targetItem.dataset.bookmarkId || '';
    const position = getDropPosition(targetItem, event.clientX);
    clearDropState();
    draggedBookmarkId = '';

    if (!droppedBookmarkId || !targetBookmarkId || droppedBookmarkId === targetBookmarkId) return;
    await reorderBookmarks(droppedBookmarkId, targetBookmarkId, position);
  }

  function updateDropTarget(targetItem: HTMLElement, clientX: number): void {
    // Bookmark Drop Target Styling (Apply exactly one before/after class based on the pointer's horizontal midpoint crossing in the bottom dock.)
    clearDropState();
    targetItem.classList.add(getDropPosition(targetItem, clientX) === 'after' ? 'drop-after' : 'drop-before');
  }

  function clearDropState(): void {
    // Bookmark Drop State Cleanup (Remove transient drag classes from every rail item so aborted drags cannot leave stale visual state.)
    for (const item of railList.querySelectorAll<HTMLElement>('.bookmark-rail-item')) {
      item.classList.remove('is-dragging', 'drop-before', 'drop-after');
    }
  }

  function getDropPosition(targetItem: HTMLElement, clientX: number): BookmarkDropPosition {
    // Bookmark Drop Position (Use the target item's horizontal midpoint to match the left-to-right reading order of the bottom dock.)
    const rect = targetItem.getBoundingClientRect();
    return clientX > rect.left + rect.width / 2 ? 'after' : 'before';
  }

  function getTargetItem(target: EventTarget | null): HTMLElement | null {
    // Bookmark Drag Target Resolution (Accept events from nested icon/fallback nodes while rejecting drops outside the rail list.)
    if (!(target instanceof Element)) return null;
    const targetItem = target.closest<HTMLElement>('.bookmark-rail-item');
    return targetItem && railList.contains(targetItem) ? targetItem : null;
  }
}
