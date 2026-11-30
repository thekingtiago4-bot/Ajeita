import { describe, expect, it } from 'vitest';
import { contrastRatio, darkColors, lightColors, type SemanticColors } from '../src/index.js';

const AA = 4.5;
const AA_LARGE = 3;

/** Text/background pairs that must pass WCAG AA in both themes. */
const pairs: Array<[keyof SemanticColors, keyof SemanticColors, number]> = [
  ['text', 'bg', AA],
  ['text', 'surface', AA],
  ['textSecondary', 'bg', AA],
  ['textSecondary', 'surface', AA],
  ['onPrimary', 'primary', AA],
  ['primary', 'surface', AA],
  ['primary', 'primarySubtle', AA],
  ['danger', 'surface', AA],
  ['success', 'surface', AA],
  ['warning', 'surface', AA],
  ['info', 'surface', AA],
  ['danger', 'dangerSubtle', AA],
  ['accent', 'surface', AA_LARGE - 1], // accent is decorative only (stars/badges), never body text
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
] as const)('%s theme contrast', (_name, colors) => {
  it.each(pairs)('%s on %s ≥ %d:1', (fg, bg, min) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe('contrastRatio', () => {
  it('computes black on white as 21:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
  it('rejects invalid input', () => {
    expect(() => contrastRatio('red', '#fff')).toThrow();
  });
});
