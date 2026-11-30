export const fontFamily = {
  display: 'BricolageGrotesque_700Bold',
  displaySemibold: 'BricolageGrotesque_600SemiBold',
  body: 'Figtree_400Regular',
  bodyMedium: 'Figtree_500Medium',
  bodySemibold: 'Figtree_600SemiBold',
} as const;

/** CSS font stacks for the web app. */
export const webFontFamily = {
  display: "'Bricolage Grotesque', 'Figtree', system-ui, sans-serif",
  body: "'Figtree', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
} as const;

export type TextVariant =
  | 'display'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'body'
  | 'bodyStrong'
  | 'bodySm'
  | 'bodySmStrong'
  | 'caption'
  | 'overline';

export interface TextStyleToken {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  textTransform?: 'uppercase';
}

export const textStyles: Record<TextVariant, TextStyleToken> = {
  display: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.6 },
  title1: { fontFamily: fontFamily.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.4 },
  title2: {
    fontFamily: fontFamily.displaySemibold,
    fontSize: 21,
    lineHeight: 28,
    letterSpacing: -0.2,
  },
  title3: { fontFamily: fontFamily.bodySemibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fontFamily.body, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fontFamily.bodySemibold, fontSize: 16, lineHeight: 24 },
  bodySm: { fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20 },
  bodySmStrong: { fontFamily: fontFamily.bodyMedium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fontFamily.body, fontSize: 12, lineHeight: 16 },
  overline: {
    fontFamily: fontFamily.bodySemibold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
};
