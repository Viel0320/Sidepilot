import {
  SIDE_PANEL_SITE_RULE_ID_BASE,
  SIDE_PANEL_SITE_RULE_ID_LIMIT
} from '../domain/dnr-rule-builder.ts';

type SidePanelRuleLeaseContext = {
  panelInstanceId?: unknown;
  panelWindowId?: unknown;
  windowId?: unknown;
};

type SidePanelRuleLease = {
  key: string;
  frameOriginFallbackRuleId: number;
  serviceWorkerBlockRuleId: number;
  ruleIds: number[];
  panelInstanceId: string;
  panelWindowId: number | null;
  origin: string;
  updatedAt: number;
};

export function createSidePanelRuleLeaseRegistry() {
  // Side Panel Rule Lease Registry (Own dynamic site-rule ID allocation and lease lookup so the worker adapter only installs or removes Chrome DNR rules.)
  const leases: Record<string, SidePanelRuleLease> = {};
  let nextSidePanelSiteRuleId = SIDE_PANEL_SITE_RULE_ID_BASE;

  return {
    getLease(parsedUrl: URL, context: SidePanelRuleLeaseContext = {}): SidePanelRuleLease {
      // Site Rule Lease Lookup (Allocate stable per-panel host rule IDs so host fallback and No-SW block rules can coexist across windows.)
      const key = getLeaseKey(parsedUrl, context);
      const existingLease = leases[key];
      if (existingLease) {
        existingLease.origin = parsedUrl.origin;
        existingLease.updatedAt = Date.now();
        return existingLease;
      }

      const frameOriginFallbackRuleId = allocateRuleId();
      const serviceWorkerBlockRuleId = allocateRuleId();
      const lease = {
        key,
        frameOriginFallbackRuleId,
        serviceWorkerBlockRuleId,
        ruleIds: [frameOriginFallbackRuleId, serviceWorkerBlockRuleId],
        panelInstanceId: getPanelInstanceId(context),
        panelWindowId: Number.isInteger(context.panelWindowId) ? context.panelWindowId as number : null,
        origin: parsedUrl.origin,
        updatedAt: Date.now()
      };
      leases[key] = lease;
      return lease;
    },
    getLeaseKey,
    getLeaseKeyFromContext,
    releaseLeaseByKey(key: string): SidePanelRuleLease | null {
      // Site Rule Lease Release (Return the removed lease so the worker can clear its Chrome DNR rules without knowing registry internals.)
      const lease = leases[key];
      if (!lease) return null;
      delete leases[key];
      return lease;
    },
    isLeasedFrameOriginFallbackRuleId(ruleId: number): boolean {
      // Leased Frame Rule Classification (Distinguish dynamic frame fallback IDs from dynamic No-SW IDs for accurate Diagnose output.)
      return Object.values(leases).some((lease) => lease.frameOriginFallbackRuleId === ruleId);
    },
    isLeasedServiceWorkerBlockRuleId(ruleId: number): boolean {
      // Leased Service Worker Rule Classification (Track dynamic No-SW block IDs separately from frame fallback IDs for matched-rule summaries.)
      return Object.values(leases).some((lease) => lease.serviceWorkerBlockRuleId === ruleId);
    }
  };

  function allocateRuleId(): number {
    // Site Rule ID Allocation (Use the reserved runtime range and wrap only after active leases are skipped to avoid collisions with shared DNR rules.)
    const activeIds = new Set(Object.values(leases).flatMap((lease) => lease.ruleIds || []));
    for (let attempts = 0; attempts < (SIDE_PANEL_SITE_RULE_ID_LIMIT - SIDE_PANEL_SITE_RULE_ID_BASE); attempts += 1) {
      const candidate = nextSidePanelSiteRuleId;
      nextSidePanelSiteRuleId += 1;
      if (nextSidePanelSiteRuleId >= SIDE_PANEL_SITE_RULE_ID_LIMIT) {
        nextSidePanelSiteRuleId = SIDE_PANEL_SITE_RULE_ID_BASE;
      }
      if (activeIds.has(candidate)) continue;
      return candidate;
    }

    throw new Error('No Side Panel DNR site rule ids are available.');
  }
}

function getLeaseKey(parsedUrl: URL, context: SidePanelRuleLeaseContext = {}): string {
  // Site Rule Lease Key (Lease one host-rule slot per panel so a panel replaces its own site rules while other windows keep theirs.)
  const panelInstanceId = getPanelInstanceId(context);
  if (panelInstanceId) return `panel:${panelInstanceId}`;
  if (Number.isInteger(context.panelWindowId)) return `window:${context.panelWindowId}`;
  return `origin:${parsedUrl.origin}`;
}

function getLeaseKeyFromContext(context: SidePanelRuleLeaseContext = {}): string {
  // Site Rule Lease Context Key (Resolve the same per-panel key shape used for allocation without requiring a URL.)
  const panelInstanceId = getPanelInstanceId(context);
  if (panelInstanceId) return `panel:${panelInstanceId}`;
  if (Number.isInteger(context.panelWindowId)) return `window:${context.panelWindowId}`;
  if (Number.isInteger(context.windowId)) return `window:${context.windowId}`;
  return '';
}

function getPanelInstanceId(context: SidePanelRuleLeaseContext = {}): string {
  // Panel Instance Id Extraction (Normalize panel ids at the lease registry edge so callers can pass raw worker message objects.)
  return typeof context.panelInstanceId === 'string' && context.panelInstanceId
    ? context.panelInstanceId
    : '';
}
