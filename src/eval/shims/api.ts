// Stand-in for @forge/api in the eval CLI. The kit's Claude adapter sends through `fetch` (Node's own here), and
// getInstallId reads the app context. Anything else from @forge/api is a Jira call, which the CLI never makes.
export const fetch = globalThis.fetch;

export function getAppContext(): { installationAri: { installationId: string } } {
  return { installationAri: { installationId: 'eval-cli' } };
}

const offline = (): never => {
  throw new Error('The eval CLI makes no Jira calls.');
};
export const asApp = offline;
export const asUser = offline;
export const route = offline;
export const webTrigger = offline;
