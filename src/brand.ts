// The one place for the product's display name, slug and accent. Always "Why Red", two words: as one word it is
// a clothing label and a phone code name. A rename touches this file, manifest.yml (Forge cannot import
// TypeScript) and the docs, nothing else.
export const BRAND = {
  displayName: 'Why Red',
  slug: 'why-red',
  // Plum, measured in design 1.2: #8B3A7E is 6.99:1 on white, #D98CC9 is 6.59:1 on #1D2125. Never used for a verdict.
  accent: { light: '#8B3A7E', dark: '#D98CC9' },
  // Jira labels and graph ids are derived from the slug so a rename keeps them consistent.
  issueLabel: 'why-red',
  causeLabelPrefix: 'sc-cause-',
  documentIdPrefix: 'why-red-',
  seedTag: 'why-red-sample',
  ingestSecretHeader: 'X-Why-Red-Secret',
} as const;
