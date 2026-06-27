type Translate = (key: string) => string;

export function applyMessageSubstitutions(message: unknown, substitutions: unknown): string {
  // I18n Message Substitution (Apply Chrome-style placeholder replacement to test-locale overrides without depending on chrome.i18n internals.)
  const values = Array.isArray(substitutions)
    ? substitutions.map((value) => String(value))
    : substitutions === undefined
      ? []
      : [String(substitutions)];
  let index = 0;
  return String(message || '').replace(/\$[A-Za-z_][\w]*\$/g, () => values[index++] || '');
}

export function applyDocumentI18n(root: Document | DocumentFragment | Element, translate: Translate): void {
  // Document I18n Projection (Apply translated text and attributes to a document, fragment, or cloned template subtree.)
  applyI18nToSubtree(root, translate);

  if (isDocument(root)) {
    for (const template of root.querySelectorAll('template')) {
      applyI18nToSubtree(template.content, translate);
    }
  }
}

export function getCurrentLocaleTag(testLocale: unknown, uiLanguage: unknown, fallback = 'zh_CN'): string {
  // Locale Tag Normalization (Convert Chrome locale folder names to BCP-47 tags used by html lang and Intl.DateTimeFormat.)
  const locale = testLocale || uiLanguage || fallback;
  return String(locale).replace(/_/g, '-');
}

export function formatDate(value: unknown, localeTag: string): string {
  // Localized Date Formatting (Render compact capture timestamps through the same locale tag projected onto the document.)
  const date = new Date(String(value || ''));
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat(localeTag, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function applyI18nToSubtree(root: Document | DocumentFragment | Element, translate: Translate): void {
  // I18n Subtree Walk (Support direct element matches and descendants so cloned templates and full documents use the same projection path.)
  for (const node of getI18nNodes(root, '[data-i18n]')) {
    node.textContent = translate(node.dataset.i18n || '');
  }

  for (const [dataKey, attr] of [
    ['i18nTitle', 'title'],
    ['i18nAriaLabel', 'aria-label'],
    ['i18nPlaceholder', 'placeholder']
  ] as const) {
    for (const node of getI18nNodes(root, `[data-${datasetKeyToAttr(dataKey)}]`)) {
      node.setAttribute(attr, translate(node.dataset[dataKey] || ''));
    }
  }
}

function getI18nNodes(root: Document | DocumentFragment | Element, selector: string): HTMLElement[] {
  // I18n Node Collection (Include the root itself when it is an element carrying translation metadata.)
  const nodes: HTMLElement[] = [];
  if ('matches' in root && root.matches?.(selector)) {
    nodes.push(root as HTMLElement);
  }
  nodes.push(...root.querySelectorAll<HTMLElement>(selector));
  return nodes;
}

function datasetKeyToAttr(key: string): string {
  // Dataset Attribute Name (Convert dataset camelCase names back to data-* attributes for selector construction.)
  return key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function isDocument(root: Document | DocumentFragment | Element): root is Document {
  // Document Root Guard (Templates should only be enumerated for full documents, not arbitrary cloned fragments.)
  return root.nodeType === 9;
}
