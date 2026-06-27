type DataTransferLike = {
  getData(type: string): string;
};

type DomParserLike = {
  parseFromString(html: string, type: string): {
    querySelector(selector: string): { href?: string; textContent?: string } | null;
  };
};

type DomParserCtor = new () => DomParserLike;

export function extractDroppedUrl(
  dataTransfer: DataTransferLike | null | undefined,
  DOMParserCtor: DomParserCtor | undefined = globalThis.DOMParser
): string {
  // Dropped URL Extraction (Prefer browser URI lists, then HTML anchors, then text patterns so drag/drop accepts links from bookmarks, pages, and plain text.)
  if (!dataTransfer) return '';

  const uriList = dataTransfer.getData('text/uri-list');
  const uri = uriList
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('#'));
  if (uri) return uri;

  const html = dataTransfer.getData('text/html');
  const href = extractHrefFromHtml(html, DOMParserCtor);
  if (href) return href;

  const plainText = dataTransfer.getData('text/plain');
  return extractUrlFromText(plainText);
}

export function extractHrefFromHtml(html: unknown, DOMParserCtor: DomParserCtor | undefined = globalThis.DOMParser): string {
  // Dropped HTML Link Extraction (Read the first anchor href from dragged HTML while tolerating runtimes without DOMParser in pure tests.)
  if (!html || !DOMParserCtor) return '';

  const doc = new DOMParserCtor().parseFromString(String(html), 'text/html');
  const link = doc.querySelector('a[href]');
  return link?.href || '';
}

export function extractUrlFromText(text: unknown): string {
  // Dropped Text URL Extraction (Find explicit http links first, then bare hosts, and finally return the raw trimmed value for validation to explain failures.)
  const value = String(text || '').trim();
  if (!value) return '';

  const explicitUrl = value.match(/https?:\/\/[^\s<>"']+/i)?.[0];
  if (explicitUrl) return explicitUrl;

  const bareUrl = value.match(/\b(?:localhost|(?:\d{1,3}\.){3}\d{1,3}|[a-z\d-]+(?:\.[a-z\d-]+)+)(?::\d+)?(?:\/[^\s<>"']*)?/i)?.[0];
  return bareUrl || value;
}

export type DroppedLinkData = {
  url: string;
  name: string;
};

export function extractLinkDataFromText(text: unknown): DroppedLinkData {
  // Dropped Text Content Heuristics (Find explicit http links first, then bare hosts, and strip out the URL part to separate the textual label from the URL address.)
  const value = String(text || '').trim();
  if (!value) return { url: '', name: '' };

  const explicitUrlMatch = value.match(/https?:\/\/[^\s<>"']+/i);
  if (explicitUrlMatch) {
    const url = explicitUrlMatch[0];
    const name = value.replace(url, '').replace(/[:：\-\s]+/g, ' ').trim();
    return { url, name };
  }

  const bareUrlMatch = value.match(/\b(?:localhost|(?:\d{1,3}\.){3}\d{1,3}|[a-z\d-]+(?:\.[a-z\d-]+)+)(?::\d+)?(?:\/[^\s<>"']*)?/i);
  if (bareUrlMatch) {
    const url = bareUrlMatch[0];
    const name = value.replace(url, '').replace(/[:：\-\s]+/g, ' ').trim();
    return { url, name };
  }

  return { url: value, name: '' };
}

export function extractDroppedLinkData(
  dataTransfer: DataTransferLike | null | undefined,
  DOMParserCtor: DomParserCtor | undefined = globalThis.DOMParser
): DroppedLinkData {
  // Dropped Link Data Extraction (Extract both URL and title from dragged elements, prioritizing rich HTML parser, then URI lists, and falling back to plain text heuristics for intelligent bookmark form auto-filling.)
  if (!dataTransfer) return { url: '', name: '' };

  const html = dataTransfer.getData('text/html');
  if (html && DOMParserCtor) {
    const doc = new DOMParserCtor().parseFromString(String(html), 'text/html');
    const link = doc.querySelector('a[href]');
    if (link) {
      return {
        url: link.href || '',
        name: (link.textContent || '').trim()
      };
    }
  }

  const uriList = dataTransfer.getData('text/uri-list');
  if (uriList) {
    const url = uriList
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#'));
    if (url) {
      return { url, name: '' };
    }
  }

  const plainText = dataTransfer.getData('text/plain');
  if (plainText) {
    return extractLinkDataFromText(plainText);
  }

  return { url: '', name: '' };
}

