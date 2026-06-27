import {
  BOOKMARK_OPEN_MODE_SIDE_PANEL,
  normalizeBookmarkOpenMode
} from '../domain/navigation-policy.ts';
import { extractDroppedLinkData } from './sidepanel-drop-url.ts';

type BookmarkDialogState = {
  editingBookmarkId: string;
};

type BookmarkDialogElements = {
  bookmarkDialog: {
    open: boolean;
    showModal(): void;
    close(): void;
  };
  bookmarkForm: {
    classList: {
      add(name: string): void;
      remove(name: string): void;
    };
    contains(target: unknown): boolean;
  };
  bookmarkDialogTitle: { textContent: string };
  bookmarkNameInput: {
    value: string;
    focus(): void;
    select(): void;
  };
  bookmarkUrlInput: {
    value: string;
    focus(): void;
    select(): void;
  };
  confirmBookmarkButton: { textContent: string };
  bookmarkFormMessage: {
    textContent: string;
    dataset: { tone?: string };
  };
  bookmarkOpenModeInputs: Array<{
    checked: boolean;
    value: string;
  }>;
  bookmarkUaModeInputs: Array<{
    checked: boolean;
    value: string;
  }>;
};


type BookmarkDialogRecord = {
  id?: unknown;
  title?: unknown;
  url?: unknown;
  openMode?: unknown;
  uaMode?: unknown;
};

type BookmarkDialogDependencies = {
  state: BookmarkDialogState;
  elements: BookmarkDialogElements;
  translate(key: string): string;
};

export function createSidePanelBookmarkDialogController({
  state,
  elements,
  translate
}: BookmarkDialogDependencies) {
  // Bookmark Dialog Controller Boundary (Own dialog field projection and openMode radio state while submit handling stays in the Side Panel adapter.)
  function openAddDialog(defaultUrl: unknown): void {
    // Add Bookmark Dialog Projection (Reset edit state and seed the URL field from the current viewer or active tab.)
    // Bookmark User-Agent Defaulting (Ensure that new bookmarks default to mobile UA mode upon dialog initialization.)
    state.editingBookmarkId = '';
    elements.bookmarkDialogTitle.textContent = translate('addBookmark');
    elements.bookmarkNameInput.value = '';
    elements.bookmarkUrlInput.value = stringFromValue(defaultUrl);
    elements.confirmBookmarkButton.textContent = translate('confirmAdd');
    setSelectedOpenMode(BOOKMARK_OPEN_MODE_SIDE_PANEL);
    setSelectedUaMode('mobile');
    setFormMessage(translate('bookmarkAutoMetaHint'));
    showDialog();
    elements.bookmarkUrlInput.focus();
    elements.bookmarkUrlInput.select();
  }

  function openEditDialog(bookmark: BookmarkDialogRecord): void {
    // Edit Bookmark Dialog Projection (Populate the dialog from the selected Bookmark and preserve the editing id for submit.)
    // Bookmark User-Agent Echoing (Ensure that the editing bookmark's User-Agent settings are populated back to the radio buttons.)
    state.editingBookmarkId = stringFromValue(bookmark.id);
    elements.bookmarkDialogTitle.textContent = translate('editBookmark');
    elements.bookmarkNameInput.value = stringFromValue(bookmark.title);
    elements.bookmarkUrlInput.value = stringFromValue(bookmark.url);
    elements.confirmBookmarkButton.textContent = translate('saveChanges');
    setSelectedOpenMode(bookmark.openMode);
    setSelectedUaMode(bookmark.uaMode);
    setFormMessage(translate('editBookmarkHint'));
    showDialog();
    elements.bookmarkNameInput.focus();
    elements.bookmarkNameInput.select();
  }

  function close(): void {
    // Bookmark Dialog Close (Clear edit state before closing so a canceled edit cannot affect the next add submit.)
    state.editingBookmarkId = '';
    elements.bookmarkDialog.close();
  }

  function getSelectedOpenMode(): string {
    // Bookmark Open Mode Read (Normalize the selected radio value before submit code persists it.)
    const selectedInput = elements.bookmarkOpenModeInputs.find((input) => input.checked);
    return normalizeBookmarkOpenMode(selectedInput?.value);
  }

  function setSelectedOpenMode(mode: unknown): void {
    // Bookmark Open Mode Projection (Keep radio checked state aligned with the normalized persisted openMode value.)
    const safeMode = normalizeBookmarkOpenMode(mode);
    for (const input of elements.bookmarkOpenModeInputs) {
      input.checked = input.value === safeMode;
    }
  }

  function getSelectedUaMode(): string {
    // Bookmark User-Agent Selection Read (Retrieve the selected User-Agent radio value before saving the Bookmark record.)
    const selectedInput = elements.bookmarkUaModeInputs.find((input) => input.checked);
    return selectedInput?.value === 'desktop' ? 'desktop' : 'mobile';
  }

  function setSelectedUaMode(mode: unknown): void {
    // Bookmark User-Agent Selection Projection (Sync the User-Agent radio button states with the bookmark's uaMode setting.)
    const safeMode = mode === 'desktop' ? 'desktop' : 'mobile';
    for (const input of elements.bookmarkUaModeInputs) {
      input.checked = input.value === safeMode;
    }
  }

  function setFormMessage(text: string, tone = 'neutral'): void {
    // Bookmark Form Message Projection (Update helper/error copy and visual tone from one dialog-owned method.)
    elements.bookmarkFormMessage.textContent = text;
    elements.bookmarkFormMessage.dataset.tone = tone;
  }

  function showDialog(): void {
    if (!elements.bookmarkDialog.open) {
      elements.bookmarkDialog.showModal();
    }
  }

  function handleDragEnter(event: DragEvent): void {
    // Dialog Drag Enter (Add visual active dragging affordance class when drag target enters the dialog boundary.)
    event.preventDefault();
    elements.bookmarkForm.classList.add('is-dragging');
  }

  function handleDragOver(event: DragEvent): void {
    // Dialog Drag Over (Mark dropEffect copy to enable proper drop target feedback in the browser.)
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  function handleDragLeave(event: DragEvent): void {
    // Dialog Drag Leave (Verify relatedTarget boundary to remove dragging visual affordance only when cursor leaves the dialog form.)
    if (!elements.bookmarkForm.contains(event.relatedTarget)) {
      elements.bookmarkForm.classList.remove('is-dragging');
    }
  }

  function handleDrop(event: DragEvent): void {
    // Dialog Drop Auto-fill (Extract both link and title text from dataTransfer to automatically fill the bookmark form with custom validation messaging.)
    event.preventDefault();
    elements.bookmarkForm.classList.remove('is-dragging');

    const data = extractDroppedLinkData(event.dataTransfer);
    if (data.url) {
      elements.bookmarkUrlInput.value = data.url;
      if (data.name) {
        elements.bookmarkNameInput.value = data.name;
      }
      setFormMessage(translate('bookmarkDragFilled'), 'success');
    } else {
      setFormMessage(translate('invalidLink'), 'error');
    }
  }

  return {
    close,
    getSelectedOpenMode,
    getSelectedUaMode,
    openAddDialog,
    openEditDialog,
    setFormMessage,
    setSelectedOpenMode,
    setSelectedUaMode,
    handleDragEnter,
    handleDragLeave,
    handleDragOver,
    handleDrop
  };
}

function stringFromValue(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}
