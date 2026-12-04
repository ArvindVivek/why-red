// The admin's settings (design 3.2: KVS `sc:settings`) and the CauseAI they select. The KVS client is injected;
// the default loads @forge/kvs on first use so tests never load Forge.
import type { CauseAI } from './contracts';
import { claudeCauseAi } from './ai/claudeCauseAi';
import { rulesOnlyCauseAi } from './ai/rulesOnlyCauseAi';

export const SETTINGS_KEY = 'sc:settings';

export interface AppSettings {
  /** Null until an admin picks a project; no issue is filed before that. */
  projectKey: string | null;
  issueTypeName: string;
  aiMode: 'ai' | 'rules';
}

/** "Bug" if the project has it (design 4.4); an admin can change it on the app page. */
export const DEFAULT_SETTINGS: AppSettings = { projectKey: null, issueTypeName: 'Bug', aiMode: 'ai' };

export interface SettingsKvs {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  /** Forge KVS answers BAD_REQUEST to a null value, so a key is cleared with delete, never set to null. */
  delete(key: string): Promise<void>;
}

export function forgeSettingsKvs(): SettingsKvs {
  return {
    async get(key) {
      return (await import('@forge/kvs')).kvs.get(key);
    },
    async set(key, value) {
      await (await import('@forge/kvs')).kvs.set(key, value);
    },
    async delete(key) {
      await (await import('@forge/kvs')).kvs.delete(key);
    },
  };
}

export async function loadSettings(kv: SettingsKvs = forgeSettingsKvs()): Promise<AppSettings> {
  const v = (await kv.get(SETTINGS_KEY)) as Partial<AppSettings> | undefined | null;
  if (!v || typeof v !== 'object') return { ...DEFAULT_SETTINGS };
  return {
    projectKey: typeof v.projectKey === 'string' && v.projectKey !== '' ? v.projectKey : null,
    issueTypeName: typeof v.issueTypeName === 'string' && v.issueTypeName !== '' ? v.issueTypeName : DEFAULT_SETTINGS.issueTypeName,
    aiMode: v.aiMode === 'rules' ? 'rules' : 'ai',
  };
}

export async function saveSettings(s: AppSettings, kv: SettingsKvs = forgeSettingsKvs()): Promise<void> {
  await kv.set(SETTINGS_KEY, s);
}

export function causeAiFor(s: Pick<AppSettings, 'aiMode'>): CauseAI {
  return s.aiMode === 'rules' ? rulesOnlyCauseAi() : claudeCauseAi();
}
