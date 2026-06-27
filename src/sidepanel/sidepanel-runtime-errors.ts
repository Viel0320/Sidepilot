export function isStaleWorkerError(error: unknown): boolean {
  // Stale Worker Error Match (Treat old extension contexts as recoverable when Vite/Chrome reloads leave an outdated runtime listener behind.)
  const message = String((error as { message?: unknown })?.message || '');
  return message.includes('Unknown message type') || message.includes('Receiving end does not exist');
}

export function isStalePrepareError(error: unknown): boolean {
  // Stale Prepare Error Match (Treat superseded frame preparations as no-ops because a newer navigation token already owns the viewer.)
  return (error as { name?: unknown })?.name === 'StaleSidePanelPrepareError'
    || String((error as { message?: unknown })?.message || '').includes('superseded this request');
}
