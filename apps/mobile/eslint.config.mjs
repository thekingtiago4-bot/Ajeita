import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import { createConfig } from '@ajeita/config/eslint';

export default [
  ...createConfig({
    tsconfigRootDir: import.meta.dirname,
    ignores: ['expo-env.d.ts', 'dist/**', 'jest.config.js'],
  }),
  {
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser, ...globals.jest } },
    rules: { ...reactHooks.configs.recommended.rules },
  },
];
