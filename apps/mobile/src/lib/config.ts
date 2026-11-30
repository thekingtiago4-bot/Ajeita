import { Platform } from 'react-native';

/**
 * API base URL. Set EXPO_PUBLIC_API_URL for devices/production.
 * Defaults: Android emulator reaches the host at 10.0.2.2; web uses localhost.
 */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:3333' : 'http://localhost:3333');
