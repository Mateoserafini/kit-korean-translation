import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export interface SecretsDeps {
  safeStorage: SafeStorageLike;
  /** Directory of the app's user data (never the project or `.nexus/`). */
  userDataDir: string;
}

export interface Secrets {
  saveApiKey(key: string): Promise<void>;
  hasApiKey(): Promise<boolean>;
  loadApiKey(): Promise<string | null>;
  clearApiKey(): Promise<void>;
}

export const API_KEY_FILE = 'api-key.bin';

export function createSecrets({ safeStorage, userDataDir }: SecretsDeps): Secrets {
  const file = path.join(userDataDir, API_KEY_FILE);
  return {
    async saveApiKey(key) {
      const trimmed = key.trim();
      if (!trimmed) throw new Error('API key is empty');
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error(
          'Secure storage is not available on this system; the API key was not saved',
        );
      }
      await fs.mkdir(userDataDir, { recursive: true });
      const temp = `${file}.tmp`;
      await fs.writeFile(temp, safeStorage.encryptString(trimmed), { mode: 0o600 });
      await fs.rename(temp, file);
    },
    async hasApiKey() {
      try {
        await fs.access(file);
        return true;
      } catch {
        return false;
      }
    },
    async loadApiKey() {
      let bytes: Buffer;
      try {
        bytes = await fs.readFile(file);
      } catch {
        return null;
      }
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('Secure storage is not available on this system');
      }
      return safeStorage.decryptString(bytes);
    },
    async clearApiKey() {
      await fs.rm(file, { force: true });
    },
  };
}
