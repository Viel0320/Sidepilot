type Translate = (key: string, substitutions?: unknown) => string;

export function formatDiagnosis(diagnosis: Record<string, any>, translate: Translate): string {
  // Diagnosis Text Formatting (Build the diagnostics dialog report from worker output while leaving localized copy ownership with the Side Panel adapter.)
  const headers = diagnosis.headers || {};
  const risks = diagnosis.frameRisk || [];
  const rules = diagnosis.sessionRules || [];
  const matchedRules = diagnosis.matchedRules || {};
  const frameRequests = diagnosis.frameRequests || [];
  const suggestion = getDiagnosisSuggestion(diagnosis, translate);

  return [
    `${translate('diagnosisRequestedUrl')}: ${diagnosis.requestedUrl || '-'}`,
    `${translate('diagnosisFinalUrl')}: ${diagnosis.finalUrl || '-'}`,
    `${translate('diagnosisRawIframe')}: ${diagnosis.rawIframe ? translate('hit') : translate('miss')}`,
    `${translate('diagnosisStatus')}: ${diagnosis.status || '-'} ${diagnosis.statusText || ''}`.trim(),
    `${translate('diagnosisSuccess')}: ${diagnosis.ok ? translate('yes') : translate('no')}`,
    `${translate('diagnosisRedirected')}: ${diagnosis.redirected ? translate('yes') : translate('no')}`,
    `${translate('diagnosisElapsed')}: ${diagnosis.elapsedMs || 0}ms`,
    `${translate('diagnosisTitle')}: ${diagnosis.title || '-'}`,
    `${translate('diagnosisError')}: ${diagnosis.error || '-'}`,
    '',
    translate('diagnosisHeadersTitle'),
    Object.keys(headers).length ? Object.entries(headers).map(([key, value]) => `- ${key}: ${value}`).join('\n') : translate('diagnosisNoKeyHeaders'),
    '',
    translate('diagnosisEmbeddingRisk'),
    risks.map((risk: string) => `- ${risk}`).join('\n'),
    '',
    translate('diagnosisDnr'),
    formatMatchedRules(matchedRules, translate),
    '',
    translate('diagnosisFrameRequests'),
    formatFrameRequests(frameRequests, translate),
    '',
    translate('diagnosisSuggestion'),
    suggestion || translate('diagnosisNoSuggestion'),
    '',
    translate('diagnosisSessionRules'),
    rules.length ? rules.map((rule: Record<string, any>) => formatSessionRule(rule, translate)).join('\\n') : translate('diagnosisNoSessionRules')
  ].join('\n');
}

export function getDiagnosisSuggestion(diagnosis: Record<string, any>, translate: Translate): string {
  // Diagnosis Suggestion Selection (Choose the most actionable recovery hint from raw iframe, DNR, frame-request, and service-worker signals.)
  if (diagnosis.rawIframe) {
    return translate('diagnosisRawIframeSuggestion');
  }

  const matchedRules = diagnosis.matchedRules || {};
  const frameRequests = diagnosis.frameRequests || [];
  const debugEvents = matchedRules.debugEvents || [];
  const hasServiceWorkerSignal = debugEvents.some((event: Record<string, any>) => /\/sw\.js(?:[?#]|$)/i.test(event.request?.url || ''));
  const hasDocumentRequest = frameRequests.some((request: Record<string, any>) => ['main_frame', 'sub_frame'].includes(request.type));
  const hasOnlyProbeRequest = !hasDocumentRequest && debugEvents.some((event: Record<string, any>) => event.request?.type === 'xmlhttprequest');

  if (!matchedRules.matchedFrameCompatibility && hasOnlyProbeRequest) {
    return translate('diagnosisOnlyProbeSuggestion');
  }

  if (!matchedRules.matchedFrameCompatibility && !hasDocumentRequest && hasServiceWorkerSignal) {
    return translate('diagnosisSwSuggestion');
  }

  if (matchedRules.matchedFrameCompatibility && hasDocumentRequest) {
    return translate('diagnosisRulesHitSuggestion');
  }

  return '';
}

export function formatMatchedRules(matchedRules: Record<string, any>, translate: Translate): string {
  // Matched Rules Formatting (Summarize recent DNR matches and diagnostic observer state without exposing worker object shapes to UI code.)
  if (!matchedRules.supported) {
    const reason = matchedRules.reason ? ` (${matchedRules.reason})` : '';
    return translate('diagnosisUnableMatchedRules', reason);
  }

  const lines: string[] = [];
  const ruleIds = matchedRules.ruleIds || [];
  const debugEvents = matchedRules.debugEvents || [];

  lines.push(ruleIds.length ? translate('diagnosisRecentRules', ruleIds.map((id: number | string) => `#${id}`).join(', ')) : translate('diagnosisNoRecentRules'));
  lines.push(translate('diagnosisFrameCompatibilityRule', matchedRules.matchedFrameCompatibility ? translate('hit') : translate('miss')));
  lines.push(translate('diagnosisMobileUaRule', matchedRules.matchedMobileUserAgent ? translate('hit') : translate('miss')));

  if (matchedRules.inspectedSince) {
    lines.push(translate('diagnosisInspectSince', matchedRules.inspectedSince));
  }

  if (debugEvents.length) {
    lines.push(translate('diagnosisRecentMatchedRequests'));
    for (const event of debugEvents.slice(0, 8)) {
      const request = event.request || {};
      const type = request.type || '-';
      const method = request.method || '-';
      const initiator = request.initiator ? ` initiator:${request.initiator}` : '';
      const documentUrl = request.documentUrl ? ` document:${request.documentUrl}` : '';
      lines.push(`  #${event.ruleId} ${type} ${method} tab:${request.tabId ?? '-'} frame:${request.frameId ?? '-'} ${request.url || '-'}${initiator}${documentUrl}`);
    }
  } else {
    lines.push(translate('diagnosisNoMatchedDebugEvents'));
  }

  return lines.join('\n');
}

export function formatSessionRule(rule: Record<string, any>, translate: Translate): string {
  // Session Rule Formatting (Render the compact dynamic rule summary shown in diagnostics.)
  if (rule.error) {
    return translate('diagnosisRuleReadFailed', rule.error);
  }

  const requestHeaders = rule.modifiedRequestHeaders?.length ? ` req:${rule.modifiedRequestHeaders.join('|')}` : '';
  const responseHeaders = rule.modifiedResponseHeaders?.length ? ` res:${rule.modifiedResponseHeaders.join('|')}` : '';
  const initiators = rule.initiatorDomains?.length ? ` initiator:${rule.initiatorDomains.join('|')}` : '';
  const tabIds = rule.tabIds?.length ? ` tab:${rule.tabIds.join('|')}` : '';

  return `- #${rule.id} ${rule.actionType || ''} ${rule.urlFilter || ''} [${(rule.resourceTypes || []).join(', ')}]${requestHeaders}${responseHeaders}${initiators}${tabIds}`;
}

export function formatFrameRequests(frameRequests: Array<Record<string, any>>, translate: Translate): string {
  // Frame Request Formatting (Render observed iframe document requests so service-worker interception and DNR misses are visible to users.)
  if (!frameRequests.length) {
    return translate('diagnosisNoFrameRequests');
  }

  return frameRequests
    .map((request) => {
      const initiator = request.initiator ? ` initiator:${request.initiator}` : '';
      const documentUrl = request.documentUrl ? ` document:${request.documentUrl}` : '';
      return `- ${request.type || '-'} ${request.method || '-'} tab:${request.tabId} frame:${request.frameId} parent:${request.parentFrameId} ${request.url || '-'}${initiator}${documentUrl}`;
    })
    .join('\n');
}
