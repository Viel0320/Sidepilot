type BookmarkMenuControllerOptions = {
  menu: HTMLElement;
  closeSettingsMenu: () => void;
  syncViewerMenuDismissLayer: () => void;
  viewport: () => { width: number; height: number };
  requestAnimationFrameImpl?: typeof requestAnimationFrame;
};

type BookmarkMenuPosition = {
  bookmarkId: string;
  x: number;
  y: number;
};

export function createSidePanelBookmarkMenuController({
  menu,
  closeSettingsMenu,
  syncViewerMenuDismissLayer,
  viewport,
  requestAnimationFrameImpl = globalThis.requestAnimationFrame
}: BookmarkMenuControllerOptions) {
  // Side Panel Bookmark Menu Controller (Own Bookmark context-menu placement, active Bookmark id storage, close semantics, and keyboard-open focus outside the large UI adapter.)
  return {
    openForElement,
    openFromPointerEvent,
    openAt,
    close,
    focusFirstItem,
    getBookmarkId
  };

  function openForElement(anchor: HTMLElement, bookmarkId: string): void {
    // Bookmark Menu Keyboard Anchor (Open the same edit/delete menu beside the focused rail item so keyboard users do not depend on mouse contextmenu events.)
    const rect = anchor.getBoundingClientRect();
    openAt({
      bookmarkId,
      x: rect.left,
      y: rect.bottom + 4
    });
    focusFirstItem();
  }

  function openFromPointerEvent(event: Pick<MouseEvent, 'clientX' | 'clientY' | 'preventDefault' | 'stopPropagation'>, bookmarkId: string): void {
    // Bookmark Menu Pointer Anchor (Use the native contextmenu pointer coordinates while keeping default browser menu suppression local to the controller.)
    event.preventDefault();
    event.stopPropagation();
    openAt({
      bookmarkId,
      x: event.clientX,
      y: event.clientY
    });
  }

  function openAt({ bookmarkId, x, y }: BookmarkMenuPosition): void {
    // Bookmark Menu Placement (Clamp the menu inside the current viewport so edit/delete commands remain reachable near window edges.)
    closeSettingsMenu();
    menu.dataset.bookmarkId = bookmarkId;
    menu.hidden = false;

    const menuRect = menu.getBoundingClientRect();
    const viewportPadding = 8;
    const { width, height } = viewport();
    const left = Math.min(x, width - menuRect.width - viewportPadding);
    const top = Math.min(y, height - menuRect.height - viewportPadding);

    menu.style.left = `${Math.max(viewportPadding, left)}px`;
    menu.style.top = `${Math.max(viewportPadding, top)}px`;
    syncViewerMenuDismissLayer();
  }

  function close(): void {
    // Bookmark Menu Close (Clear the active Bookmark id together with visibility so later edit/delete commands cannot reuse stale context.)
    menu.hidden = true;
    menu.dataset.bookmarkId = '';
    syncViewerMenuDismissLayer();
  }

  function focusFirstItem(): void {
    // Bookmark Menu Initial Focus (Move focus into keyboard-opened edit/delete commands after layout has produced the menu.)
    requestAnimationFrameImpl(() => {
      menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    });
  }

  function getBookmarkId(): string {
    // Bookmark Menu Active Id Read (Expose the selected Bookmark id without letting command handlers know the menu dataset storage detail.)
    return menu.dataset.bookmarkId || '';
  }
}
