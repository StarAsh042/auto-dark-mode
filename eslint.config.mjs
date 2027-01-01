import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const unused = ['error', { caughtErrors: 'none', argsIgnorePattern: '^_' }];

export default tseslint.config(
  { ignores: ['dist/**', 'artifacts/**', 'node_modules/**', 'docs/**', 'tools/**', 'tests/.build/**', 'vendor/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/entries/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.chrome } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': unused,
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  },
  {
    files: ['scripts/smoke-edge.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, chrome: 'readonly' } },
    rules: { 'no-unused-vars': unused, '@typescript-eslint/no-unused-vars': unused }
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-unused-vars': unused,
      '@typescript-eslint/no-unused-vars': unused,
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  }
);
