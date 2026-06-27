const SIDE_PANEL_STATE_MESSAGES = [
  'REGISTER_SIDE_PANEL_INSTANCE',
  'GET_ACTIVE_TAB',
  'SIDE_PANEL_CLOSED',
  'CLOSE_SIDE_PANEL_REQUEST'
] as const;

const CAPTURE_MESSAGES = [
  'CAPTURE_SELECTION'
] as const;

const NAVIGATION_MESSAGES = [
  'PREPARE_SIDE_PANEL_FRAME',
  'FETCH_BOOKMARK_META',
  'REQUEST_SIDE_PANEL_FRAME_NAVIGATION',
  'SIDE_PANEL_FRAME_LOCATION_CHANGED',
  'MATCH_NAVIGATION_POLICY',
  'MATCH_SITE_BLACKLIST_POLICY',
  'OPEN_WEB_URL',
  'OPEN_EXTENSION_SHORTCUTS_PAGE',
  'OPEN_WEB_URL_IN_SIDE_WINDOW'
] as const;

const DIAGNOSTICS_MESSAGES = [
  'DIAGNOSE_SIDE_PANEL_URL',
  'REFRESH_DIAGNOSTIC_OBSERVERS'
] as const;

export type ServiceWorkerMessageType =
  | typeof SIDE_PANEL_STATE_MESSAGES[number]
  | typeof CAPTURE_MESSAGES[number]
  | typeof NAVIGATION_MESSAGES[number]
  | typeof DIAGNOSTICS_MESSAGES[number];

export function isSidePanelStateMessage(type: unknown): type is typeof SIDE_PANEL_STATE_MESSAGES[number] {
  // Side Panel State Message Match (Keep the side-panel shell message vocabulary outside the worker adapter so routing changes stay localized.)
  return includesMessageType(SIDE_PANEL_STATE_MESSAGES, type);
}

export function isCaptureMessage(type: unknown): type is typeof CAPTURE_MESSAGES[number] {
  // Capture Message Match (Keep selection-capture routing independent from navigation and diagnostics workflow changes.)
  return includesMessageType(CAPTURE_MESSAGES, type);
}

export function isNavigationMessage(type: unknown): type is typeof NAVIGATION_MESSAGES[number] {
  // Navigation Message Match (Group URL launch, iframe preparation, embedded navigation, and policy lookup messages behind one routing contract.)
  return includesMessageType(NAVIGATION_MESSAGES, type);
}

export function isDiagnosticsMessage(type: unknown): type is typeof DIAGNOSTICS_MESSAGES[number] {
  // Diagnostics Message Match (Keep diagnostic fetch and DNR summary routing isolated from regular browsing workflows.)
  return includesMessageType(DIAGNOSTICS_MESSAGES, type);
}

function includesMessageType<const T extends readonly string[]>(messages: T, type: unknown): type is T[number] {
  // Message Type Membership (Accept untrusted runtime payload values without widening the typed message vocabulary.)
  return typeof type === 'string' && (messages as readonly string[]).includes(type);
}
