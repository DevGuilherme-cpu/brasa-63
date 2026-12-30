import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'src/api/schema.d.ts', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  tseslint.configs.strict,
  hooks.configs.flat.recommended,
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off' } },
  { files: ['scripts/**'], languageOptions: { globals: { console: 'readonly', Buffer: 'readonly', URL: 'readonly', window: 'readonly', process: 'readonly' } } },
);
