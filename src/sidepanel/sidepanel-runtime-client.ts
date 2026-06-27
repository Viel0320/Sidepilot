type PanelContext = {
  panelInstanceId?: string;
  panelWindowId?: number | null;
};

type RuntimePayload = Record<string, unknown>;

type RuntimeResponse = {
  ok?: boolean;
  error?: string;
  errorName?: string;
  [key: string]: unknown;
};

type ChromeRuntimeLike = {
  sendMessage(message: RuntimePayload): Promise<RuntimeResponse>;
};

type SidePanelRuntimeClientOptions = {
  chromeRuntime: ChromeRuntimeLike;
  panelContext: () => PanelContext;
  translate: (key: string) => string;
};

type TargetedRuntimeMessage = {
  panelInstanceId?: string;
  panelWindowId?: number;
};

export function createSidePanelRuntimeClient({ chromeRuntime, panelContext, translate }: SidePanelRuntimeClientOptions) {
  // Side Panel Runtime Client (Centralize worker message context, response normalization, and targeted event filtering so UI workflows do not duplicate Chrome runtime protocol details.)
  return {
    async send(payload: RuntimePayload): Promise<RuntimeResponse> {
      // Runtime Request Send (Attach the current panel identity to every worker request and convert failed worker responses into localized errors.)
      const response = await chromeRuntime.sendMessage(withPanelContext(payload));
      if (!response?.ok) {
        const error = new Error(response?.error || translate('operationFailed'));
        if (response?.errorName) error.name = response.errorName;
        throw error;
      }
      return response;
    },
    notifyClosed(): Promise<RuntimeResponse | void> {
      // Side Panel Closed Notification (Send the close event with panel routing context while ignoring teardown races when the worker is already gone.)
      return chromeRuntime.sendMessage(withPanelContext({ type: 'SIDE_PANEL_CLOSED' })).catch(() => {});
    },
    isMessageForCurrentPanel(message: TargetedRuntimeMessage | null | undefined): boolean {
      // Targeted Runtime Message Filter (Accept legacy broadcasts, but ignore worker events explicitly addressed to another Side Panel instance or browser window.)
      if (!message) return false;
      const context = panelContext();
      if (message.panelInstanceId && message.panelInstanceId !== context.panelInstanceId) return false;
      return !(
        !message.panelInstanceId
        && Number.isInteger(message.panelWindowId)
        && Number.isInteger(context.panelWindowId)
        && message.panelWindowId !== context.panelWindowId
      );
    },
    withPanelContext
  };

  function withPanelContext(payload: RuntimePayload): RuntimePayload {
    // Panel Context Envelope (Keep panel identity attachment in one place so new worker message callers cannot forget cross-window routing metadata.)
    const context = panelContext();
    return {
      ...payload,
      panelInstanceId: context.panelInstanceId,
      panelWindowId: context.panelWindowId
    };
  }
}
