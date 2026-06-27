export type ActiveTabSnapshot = {
  title?: unknown;
  url?: unknown;
} | null | undefined;

export type CaptureRecord = {
  id: string;
  kind?: string;
  text: string;
  title?: string;
  url?: string;
  createdAt: string;
  [key: string]: unknown;
};

type BuildNoteCaptureInput = {
  id: string;
  text: string;
  activeTab: ActiveTabSnapshot;
  fallbackTitle: string;
  createdAt: string;
};

export function buildNoteCaptureRecord({
  id,
  text,
  activeTab,
  fallbackTitle,
  createdAt
}: BuildNoteCaptureInput): CaptureRecord {
  // Note Capture Assembly (Convert the current page-note draft into the same capture inbox record shape used by worker-created selections.)
  return {
    id,
    kind: 'note',
    text,
    title: stringFromValue(activeTab?.title) || fallbackTitle,
    url: stringFromValue(activeTab?.url),
    createdAt
  };
}

export function getActiveNoteKey(activeTab: ActiveTabSnapshot): string {
  // Active Note Key (Strip fragments from the active tab URL so same-page anchors share one durable note draft.)
  const url = stringFromValue(activeTab?.url);
  if (!url) return '';

  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return url;
  }
}

export function mergeCaptureIntoInbox(
  captures: CaptureRecord[],
  capture: CaptureRecord,
  limit = 80
): CaptureRecord[] {
  // Capture Inbox Merge (Dedupe by capture id and keep the newest item at the top while enforcing the bounded inbox size.)
  return [capture, ...captures.filter((item) => item.id !== capture.id)].slice(0, limit);
}

export function captureMatchesQuery(capture: CaptureRecord, query: unknown): boolean {
  // Capture Search Match (Keep capture filtering independent from DOM rendering so search behavior can be regression-tested directly.)
  const normalizedQuery = stringFromValue(query).trim().toLowerCase();
  if (!normalizedQuery) return true;

  const searchable = [
    capture.text,
    capture.title,
    capture.url
  ].map(stringFromValue).join(' ').toLowerCase();
  return searchable.includes(normalizedQuery);
}

function stringFromValue(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}
