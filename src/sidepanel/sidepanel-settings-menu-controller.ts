type SettingsMenuElements = {
  settingsMenu: HTMLElement;
  settingsRootMenu: HTMLElement;
  localeMenu: HTMLElement;
  bookmarkRailSettingsButton: HTMLElement;
  reloadMenuItem?: HTMLButtonElement | null;
  openMainWindowMenuItem?: HTMLButtonElement | null;
  diagnoseMenuItem: HTMLButtonElement;
  toggleUaMenuItem?: HTMLButtonElement | null;
  languageMenuItem: HTMLButtonElement;
  railHomeButton: HTMLButtonElement;
};

type SettingsMenuState = {
  viewerUrl?: string;
  viewerUaMode?: 'mobile' | 'desktop' | string;
};

type SettingsMenuControllerOptions = {
  elements: SettingsMenuElements;
  state: () => SettingsMenuState;
  translate: (key: string) => string;
  closeBookmarkMenu: () => void;
  updateLocaleMenuState: () => void;
  syncViewerMenuDismissLayer: () => void;
  requestAnimationFrameImpl?: typeof requestAnimationFrame;
  activeElement?: () => Element | null;
};

type CloseSettingsMenuOptions = {
  restoreFocus?: boolean;
};

export function createSidePanelSettingsMenuController({
  elements,
  state,
  translate,
  closeBookmarkMenu,
  updateLocaleMenuState,
  syncViewerMenuDismissLayer,
  requestAnimationFrameImpl = globalThis.requestAnimationFrame,
  activeElement = () => globalThis.document?.activeElement ?? null
}: SettingsMenuControllerOptions) {
  // Side Panel Settings Menu Controller (Own menu visibility, roving keyboard focus, submenu switching, and viewer-dependent command state outside the large DOM adapter.)
  return {
    toggle,
    open,
    close,
    runAction,
    openLanguageSubmenu,
    showRootPanel,
    handleKeyDown,
    updateState
  };

  function toggle(event?: Pick<Event, 'stopPropagation'>): void {
    event?.stopPropagation();

    if (elements.settingsMenu.hidden) {
      open();
    } else {
      close();
    }
  }

  function open(): void {
    // Settings Menu Open (Refresh disabled command state before revealing the menu so keyboard focus never lands on an unavailable viewer action.)
    closeBookmarkMenu();
    updateState();
    showRootPanel();
    elements.settingsMenu.hidden = false;
    elements.bookmarkRailSettingsButton.classList.add('is-open');
    elements.bookmarkRailSettingsButton.setAttribute('aria-expanded', 'true');
    syncViewerMenuDismissLayer();
    focusFirstItem();
  }

  function close(options: CloseSettingsMenuOptions = {}): void {
    // Settings Menu Close (Return visual, ARIA, and submenu state to the closed root-menu baseline before optional focus restoration.)
    elements.settingsMenu.hidden = true;
    showRootPanel();
    elements.bookmarkRailSettingsButton.classList.remove('is-open');
    elements.bookmarkRailSettingsButton.setAttribute('aria-expanded', 'false');
    syncViewerMenuDismissLayer();
    if (options.restoreFocus) {
      elements.bookmarkRailSettingsButton.focus();
    }
  }

  async function runAction(action: () => void | Promise<void>): Promise<void> {
    // Settings Menu Action Boundary (Close the menu before dispatching tool commands so iframe dismissal layers and menu focus do not linger during async work.)
    close();
    await action();
  }

  function openLanguageSubmenu(event?: Pick<Event, 'stopPropagation'>): void {
    event?.stopPropagation();
    // Language Submenu Boundary (Keep the settings root responsible for tool actions while the locale picker becomes a second-level panel with the same roving focus behavior.)
    updateLocaleMenuState();
    elements.settingsRootMenu.hidden = true;
    elements.localeMenu.hidden = false;
    elements.languageMenuItem.setAttribute('aria-expanded', 'true');
    syncViewerMenuDismissLayer();
    focusFirstItem();
  }

  function showRootPanel(event?: Pick<Event, 'stopPropagation'>): void {
    event?.stopPropagation();
    elements.localeMenu.hidden = true;
    elements.settingsRootMenu.hidden = false;
    elements.languageMenuItem.setAttribute('aria-expanded', 'false');
    syncViewerMenuDismissLayer();
    if (event) {
      elements.languageMenuItem.focus();
    }
  }

  function handleKeyDown(event: KeyboardEvent): void {
    // Settings Menu Keyboard Model (Implement Escape and roving focus keys for the active menu panel so the declared ARIA menu role has matching behavior.)
    const navigationKeys = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End']);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close({ restoreFocus: true });
      return;
    }

    if (!navigationKeys.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Home') {
      focusBoundary('first');
      return;
    }
    if (event.key === 'End') {
      focusBoundary('last');
      return;
    }
    focusByDelta(event.key === 'ArrowDown' ? 1 : -1);
  }

  function updateState(): void {
    // Viewer Command Availability (Disable viewer-only commands when there is no active URL and keep the UA toggle label aligned with the current viewer mode.)
    const currentState = state();
    const hasViewer = Boolean(currentState.viewerUrl);
    if (elements.reloadMenuItem) elements.reloadMenuItem.disabled = !hasViewer;
    if (elements.openMainWindowMenuItem) elements.openMainWindowMenuItem.disabled = !hasViewer;
    elements.diagnoseMenuItem.disabled = !hasViewer;
    if (elements.toggleUaMenuItem) {
      elements.toggleUaMenuItem.textContent = translate(currentState.viewerUaMode === 'mobile' ? 'toggleUaDesktop' : 'toggleUaMobile');
      elements.toggleUaMenuItem.disabled = !hasViewer;
    }

    elements.railHomeButton.disabled = !hasViewer;
  }

  function getVisibleItems(): HTMLButtonElement[] {
    // Settings Menu Keyboard Scope (Limit roving focus to the currently visible settings panel so root commands and locale choices do not mix.)
    const activePanel = elements.localeMenu.hidden ? elements.settingsRootMenu : elements.localeMenu;
    return [...activePanel.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]')]
      .filter((button) => !button.disabled && !button.hidden);
  }

  function focusFirstItem(): void {
    // Settings Menu Initial Focus (Move keyboard users into the opened menu immediately instead of leaving focus on the rail gear.)
    requestAnimationFrameImpl(() => {
      getVisibleItems()[0]?.focus();
    });
  }

  function focusBoundary(position: 'first' | 'last'): void {
    const items = getVisibleItems();
    const target = position === 'last' ? items.at(-1) : items[0];
    target?.focus();
  }

  function focusByDelta(delta: number): void {
    // Settings Menu Roving Focus (Wrap ArrowUp and ArrowDown through visible menu items while resolving current focus lazily for mouse-opened menus.)
    const items = getVisibleItems();
    if (!items.length) return;

    const currentIndex = items.indexOf(activeElement() as HTMLButtonElement);
    const baseIndex = currentIndex >= 0 ? currentIndex : delta > 0 ? -1 : 0;
    const nextIndex = (baseIndex + delta + items.length) % items.length;
    items[nextIndex].focus();
  }
}
