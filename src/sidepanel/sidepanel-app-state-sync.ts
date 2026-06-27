// App State Change Events (Name cross-panel invalidations after domain state changes instead of IndexedDB stores so the broadcast protocol can evolve independently from repository schema.)
export const APP_STATE_BOOKMARKS_CHANGED = 'app-state:bookmarks-changed';
export const APP_STATE_CAPTURES_CHANGED = 'app-state:captures-changed';
export const APP_STATE_NOTES_CHANGED = 'app-state:notes-changed';
export const APP_STATE_PAGE_STATE_CHANGED = 'app-state:page-state-changed';
export const APP_STATE_ICONS_CHANGED = 'app-state:icons-changed';

export type AppStateChangeType =
  | typeof APP_STATE_BOOKMARKS_CHANGED
  | typeof APP_STATE_CAPTURES_CHANGED
  | typeof APP_STATE_NOTES_CHANGED
  | typeof APP_STATE_PAGE_STATE_CHANGED
  | typeof APP_STATE_ICONS_CHANGED;

export type AppStateSyncMessage = {
  source?: string;
  type?: AppStateChangeType | string;
};

export type AppStateSyncListener = (message: AppStateSyncMessage) => void;

type BroadcastChannelLike = {
  addEventListener(type: 'message', listener: (event: MessageEvent<AppStateSyncMessage>) => void): void;
  close(): void;
  postMessage(message: AppStateSyncMessage): void;
};

type BroadcastChannelConstructor = new (name: string) => BroadcastChannelLike;

type SidePanelAppStateSyncOptions = {
  BroadcastChannelCtor?: BroadcastChannelConstructor;
  createInstanceId?: () => string;
};

// App State Sync Channel Name (Keep the legacy BroadcastChannel name stable so existing Side Panel sessions can keep receiving domain invalidations during staged migration.)
const APP_STATE_SYNC_CHANNEL_NAME = 'sidepilot-db-sync';

export function createSidePanelAppStateSync({
  BroadcastChannelCtor = globalThis.BroadcastChannel,
  createInstanceId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`
}: SidePanelAppStateSyncOptions = {}) {
  // Side Panel App State Sync Adapter (Keep cross-panel invalidation transport, sender identity, and teardown state outside UI rendering and persistence workflows.)
  const instanceId = createInstanceId();
  const channel = typeof BroadcastChannelCtor === 'function'
    ? new BroadcastChannelCtor(APP_STATE_SYNC_CHANNEL_NAME)
    : null;
  const listeners = new Set<AppStateSyncListener>();
  let closed = false;

  if (channel) {
    channel.addEventListener('message', handleChannelMessage);
  }

  return {
    instanceId,
    broadcast,
    close,
    subscribe
  };

  function subscribe(listener: AppStateSyncListener): () => void {
    // App State Listener Registry (Expose domain invalidation messages without leaking BroadcastChannel event objects or source filtering to Side Panel callers.)
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function broadcast(type: AppStateChangeType): void {
    if (!channel || closed) return;

    // Cross-Panel Domain Invalidation (Broadcast only domain event names and the sender ID while IndexedDB remains the single source of truth for actual records.)
    channel.postMessage({
      source: instanceId,
      type
    });
  }

  function close(): void {
    // App State Sync Teardown (Stop outgoing invalidations and close the underlying channel before the Side Panel document is discarded.)
    closed = true;
    listeners.clear();
    channel?.close();
  }

  function handleChannelMessage(event: MessageEvent<AppStateSyncMessage>): void {
    // App State Source Filter (Ignore this panel's own writes so local UI updates do not immediately reload the same IndexedDB records.)
    const message = event?.data || {};
    if (message.source === instanceId) return;

    for (const listener of listeners) {
      listener(message);
    }
  }
}
