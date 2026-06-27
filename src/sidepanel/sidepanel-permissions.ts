export const DIAGNOSTIC_OPTIONAL_PERMISSIONS = [
  'declarativeNetRequestFeedback',
  'webRequest'
] as const;

export const SERVICE_WORKER_RECOVERY_OPTIONAL_PERMISSIONS = [
  'browsingData'
] as const;

type PermissionRequest = {
  permissions: string[];
};

type ChromePermissionsApi = {
  contains?: (request: PermissionRequest) => boolean | Promise<boolean>;
  request?: (request: PermissionRequest) => boolean | Promise<boolean>;
};

export async function requestOptionalPermissions(
  chromePermissions: ChromePermissionsApi | null | undefined,
  permissions: readonly string[]
): Promise<boolean> {
  // Optional Permission Request (Check existing grants before prompting so repeated recovery and diagnostics actions stay tied to user intent.)
  if (!chromePermissions?.request) return false;

  const request = { permissions: [...permissions] };
  try {
    if (chromePermissions.contains) {
      const alreadyGranted = await chromePermissions.contains(request);
      if (alreadyGranted) return true;
    }

    return await chromePermissions.request(request);
  } catch {
    return false;
  }
}
