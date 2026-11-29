// The per-site AI switch (contract C18). A site admin turns AI off or on at runtime through the
// kit.setAiEnabled resolver; getLlm() reads the flag on every call and returns 'ai_off' while it
// is off. LLM_PROVIDER=off still wins: with the variable off, the flag is never read.
// The flag lives in KVS, which is per installation, so each site has its own switch.
// Rule 3: this module never imports src/llm.
import { kvs } from './internal/runtime';

export const AI_SWITCH_KEY = 'kit:ai-enabled';

/** True unless a site admin turned AI off. A site that never set the flag has AI on. */
export async function getAiEnabled(): Promise<boolean> {
  return (await kvs.get<boolean>(AI_SWITCH_KEY)) !== false;
}

/** Turn AI on or off for this site. Only the admin-checked kit.setAiEnabled resolver calls it. */
export async function setAiEnabled(enabled: boolean): Promise<void> {
  await kvs.set(AI_SWITCH_KEY, enabled === true);
}
