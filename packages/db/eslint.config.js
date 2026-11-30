import { createConfig } from '@ajeita/config/eslint';
export default createConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: ['src/generated/**'],
});
