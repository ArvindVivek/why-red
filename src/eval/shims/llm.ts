// Stand-in for @forge/llm, which throws at import outside Forge. The eval CLI runs the kit with LLM_PROVIDER=claude,
// so these are never called; if they are, the kit turns the throw into a rules answer.
const unavailable = async (): Promise<never> => {
  throw new Error('Forge LLM is not available in the eval CLI.');
};
export const chat = unavailable;
export const list = unavailable;
