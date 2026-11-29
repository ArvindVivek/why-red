import { getAppContext } from '@forge/api';

/**
 * The current installation id (contract C5). It stays the same across upgrades and changes on
 * reinstall. Read per call, never cached at module level, because module state can be shared
 * between tenants in the Forge runtime.
 */
export function getInstallId(): string {
  return getAppContext().installationAri.installationId;
}
