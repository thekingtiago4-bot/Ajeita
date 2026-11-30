import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import { createConfig } from '@ajeita/config/eslint';

export default [
  ...createConfig({ tsconfigRootDir: import.meta.dirname, ignores: ['next-env.d.ts'] }),
  {
    plugins: { '@next/next': nextPlugin, 'react-hooks': reactHooks },
    rules: { ...nextPlugin.configs.recommended.rules, ...reactHooks.configs.recommended.rules },
  },
];
