export const FRAME_SHARED_RULE_IDS = [1001, 1002] as const;
export const FRAME_COMPAT_RULE_IDS = [...FRAME_SHARED_RULE_IDS, 1003] as const;
export const MOBILE_UA_RULE_IDS = [1011, 1012, 1013] as const;
export const SERVICE_WORKER_BLOCK_RULE_IDS = [1021] as const;
export const SIDE_PANEL_SHARED_RULE_IDS = [
  ...FRAME_SHARED_RULE_IDS,
  ...MOBILE_UA_RULE_IDS
] as const;
export const SIDE_PANEL_SITE_RULE_ID_BASE = 2000;
export const SIDE_PANEL_SITE_RULE_ID_LIMIT = 4000;
export const SIDE_PANEL_RULE_IDS = [
  ...SIDE_PANEL_SHARED_RULE_IDS,
  ...FRAME_COMPAT_RULE_IDS.slice(2),
  ...SERVICE_WORKER_BLOCK_RULE_IDS
] as const;

export const SIDE_WINDOW_UA_RULE_ID = 1031;
export const SIDE_WINDOW_RULE_IDS = [SIDE_WINDOW_UA_RULE_ID] as const;

// DNR Priority Contract (Centralize Chrome DNR rule ordering so block rules win over header rewrites and fallback document rules remain lower than extension-initiated rules.)
export const DNR_PRIORITY_SERVICE_WORKER_BLOCK = 300;
export const DNR_PRIORITY_FRAME_EXTENSION_INITIATOR = 220;
export const DNR_PRIORITY_FRAME_TAB_FALLBACK = 210;
export const DNR_PRIORITY_FRAME_ORIGIN_FALLBACK = 200;
export const DNR_PRIORITY_SIDE_WINDOW_MOBILE_UA = 140;
export const DNR_PRIORITY_MOBILE_UA_SUBRESOURCE = 130;

// DNR Rule Type Boundary (Model only the Chrome declarativeNetRequest fields produced by this builder so phase one gains safety without importing broad browser API typings.)
const DOCUMENT_RESOURCE_TYPES = ['main_frame', 'sub_frame'] as const;
const TARGET_DOCUMENT_RESOURCE_TYPES = [...DOCUMENT_RESOURCE_TYPES, 'other'] as const;
const MOBILE_SUBRESOURCE_TYPES = [
  'stylesheet',
  'script',
  'image',
  'font',
  'xmlhttprequest',
  'media',
  'other'
] as const;
const SIDE_WINDOW_MOBILE_RESOURCE_TYPES = [
  'main_frame',
  'sub_frame',
  ...MOBILE_SUBRESOURCE_TYPES
] as const;

type DnrResourceType =
  | typeof TARGET_DOCUMENT_RESOURCE_TYPES[number]
  | typeof MOBILE_SUBRESOURCE_TYPES[number];

type DnrHeaderOperation = 'remove' | 'set';
type DnrRuleActionType = 'modifyHeaders' | 'block';

export type DnrHeaderOperationRecord = {
  header: string;
  operation: DnrHeaderOperation;
  value?: string;
};

export type DnrRuleAction = {
  type: DnrRuleActionType;
  requestHeaders?: DnrHeaderOperationRecord[];
  responseHeaders?: DnrHeaderOperationRecord[];
};

export type DnrRuleCondition = {
  regexFilter?: string;
  urlFilter?: string;
  initiatorDomains?: string[];
  tabIds?: number[];
  resourceTypes: readonly DnrResourceType[];
};

export type DnrRule = {
  id: number;
  priority: number;
  action: DnrRuleAction;
  condition: DnrRuleCondition;
};

export type SidePanelRuleUpdatePlan = {
  removeRuleIds: number[];
  addRules: DnrRule[];
};

export type FrameCompatibilityRuleIds = {
  frameOriginFallbackRuleId?: number;
};

export type DnrSessionRuleSummary = {
  id?: number;
  priority?: number;
  resourceTypes: readonly DnrResourceType[];
  actionType: DnrRuleActionType | '';
  modifiedRequestHeaders: string[];
  modifiedResponseHeaders: string[];
  initiatorDomains: string[];
  tabIds: number[];
  urlFilter: string;
};

export function getSidePanelRuleIds(): number[] {
  // Side Panel Rule ID Snapshot (Return a fresh array so callers can remove all side-panel session rules without mutating module constants.)
  return [...SIDE_PANEL_RULE_IDS];
}

export function getSidePanelSharedRuleIds(): number[] {
  // Shared Side Panel Rule ID Snapshot (Expose only global extension-scoped rules so callers can refresh them without evicting site leases.)
  return [...SIDE_PANEL_SHARED_RULE_IDS];
}

export function buildSidePanelRuleUpdatePlan(
  leaseRuleIds: readonly number[] | null | undefined,
  sharedRules: readonly DnrRule[] | null | undefined,
  siteRules: readonly DnrRule[] | null | undefined
): SidePanelRuleUpdatePlan {
  // Side Panel Rule Update Plan (Build the worker's scoped DNR replacement shape so shared rules refresh globally while only the caller's site lease is removed.) The plan deliberately excludes legacy fixed host rule IDs and unrelated site leases.
  return {
    removeRuleIds: [
      ...SIDE_PANEL_SHARED_RULE_IDS,
      ...normalizeDnrList(leaseRuleIds)
    ],
    addRules: [
      ...normalizeDnrList(sharedRules),
      ...normalizeDnrList(siteRules)
    ]
  };
}

export function isSidePanelSiteRuleId(ruleId: unknown): boolean {
  // Site Rule ID Range Check (Identify leased host-specific rules without hard-coding every runtime lease id into diagnostics.)
  return Number.isInteger(ruleId)
    && Number(ruleId) >= SIDE_PANEL_SITE_RULE_ID_BASE
    && Number(ruleId) < SIDE_PANEL_SITE_RULE_ID_LIMIT;
}

export function getFrameCompatibilityRuleIds(): number[] {
  // Frame Compatibility Rule ID Snapshot (Expose the frame-header rule group for diagnostics without leaking the mutable constant.)
  return [...FRAME_COMPAT_RULE_IDS];
}

export function getMobileUaRuleIds(): number[] {
  // Mobile UA Rule ID Snapshot (Expose the mobile User-Agent rule group for diagnostics without duplicating numeric IDs.)
  return [...MOBILE_UA_RULE_IDS];
}

export function getSideWindowRuleIds(): number[] {
  // Side Window Rule ID Snapshot (Return the companion-window rule IDs used for scoped cleanup and replacement.)
  return [...SIDE_WINDOW_RULE_IDS];
}

export function buildSideWindowMobileUaRule(tabId: number, includeClientHints: boolean): DnrRule {
  // Side Window Mobile UA Rule (Scope mobile User-Agent headers to one companion popup tab so normal browser tabs are untouched.)
  return {
    id: SIDE_WINDOW_UA_RULE_ID,
    priority: DNR_PRIORITY_SIDE_WINDOW_MOBILE_UA,
    action: {
      type: 'modifyHeaders',
      requestHeaders: buildMobileRequestHeaders(includeClientHints)
    },
    condition: {
      tabIds: [tabId],
      resourceTypes: SIDE_WINDOW_MOBILE_RESOURCE_TYPES
    }
  };
}

export function buildSharedFrameCompatibilityRules(
  includeExtensionInitiatorRule: boolean,
  useMobileUserAgent: boolean,
  includeClientHints: boolean,
  extensionId: string
): DnrRule[] {
  // Shared Frame Compatibility Rules (Keep extension-wide iframe document rules reusable across panels while host-specific fallback rules live in separate leases.)
  const rules: DnrRule[] = [];
  const sidePanelDocumentAction = buildDocumentRequestAction(useMobileUserAgent, includeClientHints);
  const fallbackDocumentAction = buildDocumentRequestAction(false, includeClientHints);

  if (includeExtensionInitiatorRule) {
    rules.push({
      id: 1001,
      priority: DNR_PRIORITY_FRAME_EXTENSION_INITIATOR,
      action: sidePanelDocumentAction,
      condition: {
        regexFilter: '^https?://',
        initiatorDomains: [extensionId],
        resourceTypes: DOCUMENT_RESOURCE_TYPES
      }
    });
  }

  rules.push({
    id: 1002,
    priority: DNR_PRIORITY_FRAME_TAB_FALLBACK,
    action: fallbackDocumentAction,
    condition: {
      regexFilter: '^https?://',
      tabIds: [-1],
      resourceTypes: DOCUMENT_RESOURCE_TYPES
    }
  });

  return rules;
}

export function buildFrameCompatibilityRules(
  parsedUrl: URL,
  includeExtensionInitiatorRule: boolean,
  useMobileUserAgent: boolean,
  includeClientHints: boolean,
  extensionId: string,
  siteRuleIds: FrameCompatibilityRuleIds = {}
): DnrRule[] {
  // Frame Compatibility Rules (Compose shared iframe rules with the leased host fallback rule for callers that still need the complete set.)
  return [
    ...buildSharedFrameCompatibilityRules(includeExtensionInitiatorRule, useMobileUserAgent, includeClientHints, extensionId),
    buildFrameOriginFallbackRule(parsedUrl, siteRuleIds.frameOriginFallbackRuleId || FRAME_COMPAT_RULE_IDS[2], includeClientHints)
  ];
}

export function buildFrameOriginFallbackRule(parsedUrl: URL, ruleId: number, includeClientHints: boolean): DnrRule {
  // Leased Frame Origin Fallback Rule (Scope host-specific no-tab document matching to a caller-owned rule id so multiple panels can coexist.)
  return {
    id: ruleId,
    priority: DNR_PRIORITY_FRAME_ORIGIN_FALLBACK,
    action: buildDocumentRequestAction(false, includeClientHints),
    condition: {
      urlFilter: `|${parsedUrl.protocol}//${parsedUrl.host}/`,
      tabIds: [-1],
      resourceTypes: TARGET_DOCUMENT_RESOURCE_TYPES
    }
  };
}

export function buildFrameHeaderRemovalAction(): DnrRuleAction {
  // Frame Header Removal Action (Provide a reusable action for diagnostics or future rules that only need embedding headers stripped.)
  return {
    type: 'modifyHeaders',
    responseHeaders: buildFrameResponseHeaderRemovals()
  };
}

export function buildMobileUserAgentRules(
  includeExtensionInitiatorRule: boolean,
  includeClientHints: boolean,
  useMobileUserAgent = true,
  extensionId: string
): DnrRule[] {
  // Mobile User-Agent Rules (Apply mobile request headers to Side Panel subresources only when an extension initiator scope is available.)
  if (!useMobileUserAgent || !includeExtensionInitiatorRule) {
    return [];
  }

  return [
    {
      id: 1011,
      priority: DNR_PRIORITY_MOBILE_UA_SUBRESOURCE,
      action: buildMobileUserAgentAction(includeClientHints),
      condition: {
        regexFilter: '^https?://',
        initiatorDomains: [extensionId],
        resourceTypes: MOBILE_SUBRESOURCE_TYPES
      }
    }
  ];
}

export function buildServiceWorkerBlockRules(
  parsedUrl: URL,
  shouldBlockServiceWorker: boolean,
  ruleId: number = SERVICE_WORKER_BLOCK_RULE_IDS[0]
): DnrRule[] {
  // Service Worker Block Rules (Add the no-SW reload guard only when Navigation Policy asks for service-worker bypass.)
  return shouldBlockServiceWorker ? [buildServiceWorkerBlockRule(parsedUrl, ruleId)] : [];
}

export function summarizeDnrSessionRule(rule: Partial<DnrRule>): DnrSessionRuleSummary {
  // DNR Session Rule Summary (Shape Chrome session rules into the compact diagnostic payload shown in the Side Panel.)
  return {
    id: rule.id,
    priority: rule.priority,
    resourceTypes: rule.condition?.resourceTypes || [],
    actionType: rule.action?.type || '',
    modifiedRequestHeaders: (rule.action?.requestHeaders || []).map((header) => header.header),
    modifiedResponseHeaders: (rule.action?.responseHeaders || []).map((header) => header.header),
    initiatorDomains: rule.condition?.initiatorDomains || [],
    tabIds: rule.condition?.tabIds || [],
    urlFilter: rule.condition?.urlFilter || rule.condition?.regexFilter || ''
  };
}

function buildDocumentRequestAction(useMobileUserAgent: boolean, includeClientHints: boolean): DnrRuleAction {
  // Document Request Action (Combine frame-header removals with optional mobile headers for top-level iframe document loads.)
  const action: DnrRuleAction = {
    type: 'modifyHeaders',
    responseHeaders: buildFrameResponseHeaderRemovals()
  };

  if (useMobileUserAgent) {
    action.requestHeaders = buildMobileRequestHeaders(includeClientHints);
  }

  return action;
}

function buildFrameResponseHeaderRemovals(): DnrHeaderOperationRecord[] {
  // Frame Response Header Removals (Strip common embedding and cross-origin isolation headers that block Side Panel iframe rendering.)
  return [
    { header: 'x-frame-options', operation: 'remove' },
    { header: 'frame-options', operation: 'remove' },
    { header: 'content-security-policy', operation: 'remove' },
    { header: 'content-security-policy-report-only', operation: 'remove' },
    { header: 'x-content-security-policy', operation: 'remove' },
    { header: 'x-webkit-csp', operation: 'remove' },
    { header: 'cross-origin-opener-policy', operation: 'remove' },
    { header: 'cross-origin-opener-policy-report-only', operation: 'remove' },
    { header: 'cross-origin-embedder-policy', operation: 'remove' },
    { header: 'cross-origin-embedder-policy-report-only', operation: 'remove' },
    { header: 'cross-origin-resource-policy', operation: 'remove' },
    { header: 'origin-agent-cluster', operation: 'remove' }
  ];
}

function buildMobileUserAgentAction(includeClientHints: boolean): DnrRuleAction {
  // Mobile User-Agent Action (Bundle UA and Client Hints modifications into one DNR modifyHeaders action.)
  return {
    type: 'modifyHeaders',
    requestHeaders: buildMobileRequestHeaders(includeClientHints)
  };
}

function buildMobileRequestHeaders(includeClientHints: boolean): DnrHeaderOperationRecord[] {
  // Mobile Request Headers (Set the Android mobile UA and optional Client Hints used by pages that branch on mobile detection.)
  const requestHeaders: DnrHeaderOperationRecord[] = [
    {
      header: 'user-agent',
      operation: 'set',
      value: buildMobileUserAgent()
    }
  ];

  if (includeClientHints) {
    requestHeaders.push(
      {
        header: 'sec-ch-ua-mobile',
        operation: 'set',
        value: '?1'
      },
      {
        header: 'sec-ch-ua-platform',
        operation: 'set',
        value: '"Android"'
      }
    );
  }

  return requestHeaders;
}

function normalizeDnrList<T>(value: readonly T[] | null | undefined): T[] {
  // DNR List Normalization (Treat absent update-plan inputs as empty lists so callers do not need branchy remove/add assembly.) The returned array is copied to keep builder outputs detached from caller-owned arrays.
  return Array.isArray(value) ? [...value] : [];
}

function buildMobileUserAgent(): string {
  // Mobile User-Agent Value (Keep the mobile UA string in the rule builder so all DNR rules use the same browser identity.)
  return 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36 EdgA/148.0.0.0';
}

function buildServiceWorkerBlockRule(parsedUrl: URL, ruleId: number): DnrRule {
  // Service Worker Script Block Rule (Block the common /sw.js registration script for the target origin during no-SW reloads.)
  return {
    id: ruleId,
    priority: DNR_PRIORITY_SERVICE_WORKER_BLOCK,
    action: {
      type: 'block'
    },
    condition: {
      urlFilter: `|${parsedUrl.protocol}//${parsedUrl.host}/sw.js`,
      tabIds: [-1],
      resourceTypes: ['script', 'other']
    }
  };
}
