/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // Router-level flow tests render the whole app; give them headroom when CI runs tasks in parallel.
  testTimeout: 20000,
  setupFiles: ['<rootDir>/jest.setup.ts'],
  testMatch: ['<rootDir>/src/**/*.test.tsx', '<rootDir>/src/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|phosphor-react-native|standard-navigation|react-native-svg|@ajeita/.*)',
  ],
};
