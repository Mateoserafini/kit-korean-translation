import { app, safeStorage } from 'electron';
import { createSecrets } from './secrets';

/** Secrets bound to Electron's `safeStorage` and `userData` (thin adapter, not unit-tested). */
export function createElectronSecrets() {
  return createSecrets({ safeStorage, userDataDir: app.getPath('userData') });
}
