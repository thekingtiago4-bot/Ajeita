/** 4pt grid. Index = step. */
export const space = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96] as const;
export type SpaceStep = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const radius = { xs: 6, sm: 10, md: 14, lg: 20, pill: 999 } as const;

export const size = {
  touchTarget: 48,
  buttonMd: 48,
  buttonLg: 56,
  icon: 24,
  iconSm: 20,
  avatarSm: 32,
  avatarMd: 48,
  avatarLg: 72,
  screenGutter: 16,
} as const;

export const elevation = {
  raised: {
    shadowColor: '#221F1B',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  overlay: {
    shadowColor: '#221F1B',
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

export const motion = {
  duration: { fast: 120, base: 200, slow: 320 },
  easing: { standard: [0.2, 0, 0, 1] as const },
} as const;
