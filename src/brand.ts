// The one place for the product's display name, slug and accent. The name is under review: a rename
// touches this file, manifest.yml (Forge cannot import TypeScript) and the docs, nothing else.
export const BRAND = {
  displayName: 'Same Cause',
  slug: 'same-cause',
  // Plum, measured in design 1.2: #8B3A7E is 6.99:1 on white, #D98CC9 is 6.59:1 on #1D2125. Never used for a verdict.
  accent: { light: '#8B3A7E', dark: '#D98CC9' },
  // Jira labels and graph ids are derived from the slug so a rename keeps them consistent.
  issueLabel: 'same-cause',
  causeLabelPrefix: 'sc-cause-',
  documentIdPrefix: 'same-cause-',
  seedTag: 'same-cause-sample',
  ingestSecretHeader: 'X-Same-Cause-Secret',
} as const;
