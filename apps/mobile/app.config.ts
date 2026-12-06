import { type ConfigContext, type ExpoConfig } from 'expo/config';

/**
 * Extends app.json. EXPO_BASE_URL publishes the web build under a subpath
 * (GitHub Pages demo: /Ajeita/app — DEC-030).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig;
  const baseUrl = process.env.EXPO_BASE_URL;
  return { ...base, experiments: { ...base.experiments, ...(baseUrl ? { baseUrl } : {}) } };
};
