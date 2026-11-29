// `node --import tsx --import ./src/eval/shims/register.mjs src/eval/cli.ts`: points the Forge packages the kit's
// LLM code imports at local stand-ins, so `--ai claude` runs the real kit getLlm() outside Forge without editing
// src/kit/. Registered after tsx, so this hook runs first and tsx then loads the .ts shims.
import { register } from 'node:module';

const hooks = `
const SHIMS = { '@forge/kvs': 'kvs.ts', '@forge/api': 'api.ts', '@forge/sql': 'sql.ts', '@forge/llm': 'llm.ts' };
const base = ${JSON.stringify(new URL('./', import.meta.url).href)};
export async function resolve(specifier, context, next) {
  const file = SHIMS[specifier];
  return file ? { url: new URL(file, base).href, shortCircuit: true } : next(specifier, context);
}
`;

register(`data:text/javascript,${encodeURIComponent(hooks)}`);
