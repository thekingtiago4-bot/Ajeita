/** Raw palette. Components must use `semantic` colors, never these directly. */
export const palette = {
  mata: {
    50: '#E8F3EF',
    100: '#C9E3D9',
    200: '#9CCBB9',
    300: '#64AD93',
    400: '#3FA585',
    500: '#1F7F63',
    600: '#156B54',
    700: '#0E5A47',
    800: '#0A4637',
    900: '#063328',
  },
  ocre: {
    50: '#FDF6EA',
    100: '#FBEBD2',
    200: '#F6D6A3',
    300: '#F0BE6E',
    500: '#E8A33D',
    700: '#A86A12',
    900: '#5C3A08',
  },
  pedra: {
    0: '#FFFFFF',
    25: '#FBFAF8',
    50: '#F5F3EF',
    100: '#EAE6DF',
    200: '#D7D1C6',
    400: '#A39B8D',
    600: '#6B6458',
    800: '#3A352E',
    900: '#221F1B',
  },
  green: { 600: '#1F7A4D', 50: '#E6F4EC' },
  amber: { 700: '#9E5E00', 50: '#FDF1DE' },
  red: { 600: '#B33A27', 50: '#FBEAE6' },
  blue: { 600: '#2C5F8A', 50: '#E7EFF6' },
  night: { 0: '#141311', 1: '#1E1C19', 2: '#2A2724', 3: '#3A3632' },
} as const;

export interface SemanticColors {
  bg: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textDisabled: string;
  textInverse: string;
  primary: string;
  primaryPressed: string;
  primarySubtle: string;
  onPrimary: string;
  accent: string;
  accentSubtle: string;
  success: string;
  successSubtle: string;
  warning: string;
  warningSubtle: string;
  danger: string;
  dangerSubtle: string;
  info: string;
  infoSubtle: string;
  overlay: string;
}

export const lightColors: SemanticColors = {
  bg: palette.pedra[25],
  surface: palette.pedra[0],
  surfaceMuted: palette.pedra[50],
  border: palette.pedra[100],
  borderStrong: palette.pedra[200],
  text: palette.pedra[900],
  textSecondary: palette.pedra[600],
  textDisabled: palette.pedra[400],
  textInverse: palette.pedra[0],
  primary: palette.mata[700],
  primaryPressed: palette.mata[800],
  primarySubtle: palette.mata[50],
  onPrimary: palette.pedra[0],
  accent: palette.ocre[500],
  accentSubtle: palette.ocre[100],
  success: palette.green[600],
  successSubtle: palette.green[50],
  warning: palette.amber[700],
  warningSubtle: palette.amber[50],
  danger: palette.red[600],
  dangerSubtle: palette.red[50],
  info: palette.blue[600],
  infoSubtle: palette.blue[50],
  overlay: 'rgba(34, 31, 27, 0.48)',
};

export const darkColors: SemanticColors = {
  bg: palette.night[0],
  surface: palette.night[1],
  surfaceMuted: palette.night[2],
  border: palette.night[3],
  borderStrong: '#4A4540',
  text: '#F3F0EA',
  textSecondary: '#B9B1A4',
  textDisabled: '#7A7368',
  textInverse: palette.pedra[900],
  primary: palette.mata[400],
  primaryPressed: palette.mata[300],
  primarySubtle: '#112B23',
  onPrimary: palette.night[0],
  accent: palette.ocre[300],
  accentSubtle: '#3A2C14',
  success: '#5BBF8A',
  successSubtle: '#15301F',
  warning: '#E9A84A',
  warningSubtle: '#33260F',
  danger: '#EE7A65',
  dangerSubtle: '#3A1C16',
  info: '#7FAED6',
  infoSubtle: '#16283A',
  overlay: 'rgba(0, 0, 0, 0.6)',
};
