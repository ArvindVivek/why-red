import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      'src/kit/**',
      'spikes/**/node_modules/**',
      'demo/sources/**',
      'demo/raw/**',
      'seed/**',
      'eval/results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['static/app/src/**/*.{ts,tsx}', 'src/frontend/**/*.tsx'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // The frozen resolver contract (build-plan 4.1) imports `Cause` without using it. The file is copied
    // exactly as the plan freezes it, so the rule is relaxed here instead of editing the contract.
    files: ['src/resolverContracts.ts'],
    rules: { '@typescript-eslint/no-unused-vars': 'off' },
  },
  {
    // Ambient declarations copied verbatim from the kit contract.
    files: ['src/kit.d.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': 'off' },
  },
);
