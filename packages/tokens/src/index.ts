export * from './brand.js';
export * from './colors.js';
export * from './contrast.js';
export * from './layout.js';
export * from './typography.js';

import { darkColors, lightColors, type SemanticColors } from './colors.js';
import { elevation, motion, radius, size, space } from './layout.js';
import { fontFamily, textStyles } from './typography.js';

export interface Theme {
  scheme: 'light' | 'dark';
  colors: SemanticColors;
  space: typeof space;
  radius: typeof radius;
  size: typeof size;
  elevation: typeof elevation;
  motion: typeof motion;
  text: typeof textStyles;
  fontFamily: typeof fontFamily;
}

const base = { space, radius, size, elevation, motion, text: textStyles, fontFamily };

export const lightTheme: Theme = { scheme: 'light', colors: lightColors, ...base };
export const darkTheme: Theme = { scheme: 'dark', colors: darkColors, ...base };
