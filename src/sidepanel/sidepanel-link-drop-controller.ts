type LinkDropElements = {
  linkDropZone: {
    classList: {
      add(name: string): void;
      remove(name: string): void;
    };
    contains(target: unknown): boolean;
  };
  bookmarkRailList: {
    contains(target: unknown): boolean;
  };
  bookmarkDialog?: {
    contains(target: unknown): boolean;
  };
};

type DragEventLike = {
  type?: string;
  target?: unknown;
  relatedTarget?: unknown;
  dataTransfer?: {
    dropEffect?: string;
  } | null;
  preventDefault(): void;
};

type LinkDropControllerDependencies = {
  elements: LinkDropElements;
  hasViewerUrl(): boolean;
  translate(key: string): string;
  setDropMessage(text: string, tone?: string): void;
  openDroppedLink(dataTransfer: unknown, options?: Record<string, unknown>): Promise<void>;
};

export function createSidePanelLinkDropController({
  elements,
  hasViewerUrl,
  translate,
  setDropMessage,
  openDroppedLink
}: LinkDropControllerDependencies) {
  // Link Drop Controller Boundary (Own drag-hover styling and page-level drop interception while URL extraction remains in a pure helper.)
  function handleDropZoneDragEnter(event: DragEventLike): void {
    // Drop Zone Enter (Show the active drop affordance only when the pointer enters the intentional URL drop surface.)
    event.preventDefault();
    elements.linkDropZone.classList.add('is-dragging');
    setDropMessage(translate('dropCheckLink'));
  }

  function handleDropZoneDragOver(event: DragEventLike): void {
    // Drop Zone Over (Keep browser navigation suppressed and advertise copy semantics for dropped links.)
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  function handleDropZoneDragLeave(event: DragEventLike): void {
    // Drop Zone Leave (Reset hover styling only when the pointer leaves the full drop zone instead of a child element.)
    if (!elements.linkDropZone.contains(event.relatedTarget)) {
      elements.linkDropZone.classList.remove('is-dragging');
      setDropMessage(translate(hasViewerUrl() ? 'dropReplaceCurrent' : 'dropMessageDefault'));
    }
  }

  async function handleLinkDrop(event: DragEventLike): Promise<void> {
    // Link Drop (Clear transient hover state and delegate dropped data to the URL-open pipeline.)
    event.preventDefault();
    elements.linkDropZone.classList.remove('is-dragging');
    await openDroppedLink(event.dataTransfer || null, {
      invalidStatus: translate('invalidLink')
    });
  }

  function preventPageDropNavigation(event: DragEventLike): void {
    // Page Drop Guard (Block accidental browser navigations outside the explicit link drop zone and Bookmark Rail surfaces.)
    if (isLinkDropTarget(event.target)) {
      return;
    }

    if (event.type === 'dragover') {
      event.preventDefault();
    }

    if (event.type === 'drop') {
      event.preventDefault();
      setDropMessage(translate('dropInPreviewOnly'));
    }
  }

  function isLinkDropTarget(target: unknown): boolean {
    // Link Drop Target Boundary (Treat the visible drop zone, Bookmark Rail, and Bookmark Dialog as the only intentional page-level drop surfaces.)
    return elements.linkDropZone.contains(target)
      || elements.bookmarkRailList.contains(target)
      || !!elements.bookmarkDialog?.contains(target);
  }

  return {
    handleDropZoneDragEnter,
    handleDropZoneDragLeave,
    handleDropZoneDragOver,
    handleLinkDrop,
    isLinkDropTarget,
    preventPageDropNavigation
  };
}
