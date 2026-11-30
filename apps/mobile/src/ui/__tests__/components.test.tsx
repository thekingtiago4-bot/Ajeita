import { ALL_CATEGORIES } from '@ajeita/shared';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithTheme } from '@/test-utils';
import { initials } from '../Avatar';
import { Button } from '../Button';
import { isIconName } from '../icons';
import { ProCard } from '../ProCard';
import { RatingSummary } from '../RatingSummary';

describe('Button', () => {
  it('fires onPress and exposes accessibility role', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Pedir orçamentos" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Pedir orçamentos' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire while loading and reports busy state', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Enviar" loading onPress={onPress} />);
    const btn = screen.getByRole('button', { name: 'Enviar' });
    await fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
    expect(btn).toBeBusy();
  });
});

describe('RatingSummary', () => {
  it('shows bayesian rating, review and job counts in pt-BR', async () => {
    await renderWithTheme(<RatingSummary ratingSum={645} ratingCount={132} completedJobs={1318} />);
    expect(screen.getByText('4,9')).toBeOnTheScreen();
    expect(screen.getByLabelText('Nota 4,9, 132 avaliações, 1.318 serviços')).toBeOnTheScreen();
  });

  it('labels professionals without reviews as new', async () => {
    await renderWithTheme(<RatingSummary ratingSum={0} ratingCount={0} completedJobs={0} />);
    expect(screen.getByText(/Novo no Ajeita/)).toBeOnTheScreen();
  });

  it('uses singular forms', async () => {
    await renderWithTheme(<RatingSummary ratingSum={5} ratingCount={1} completedJobs={1} />);
    expect(screen.getByLabelText(/1 avaliação, 1 serviço$/)).toBeOnTheScreen();
  });
});

describe('ProCard', () => {
  it('renders price, distance and an accessible label', async () => {
    await renderWithTheme(
      <ProCard
        pro={{
          id: '1',
          name: 'Josué Andrade',
          craft: 'Marido de aluguel',
          verified: true,
          distanceKm: 1.8,
          ratingSum: 45,
          ratingCount: 10,
          completedJobs: 20,
          startingPriceCents: 9000,
        }}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText('R$ 90')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Josué Andrade, Marido de aluguel, a 1,8 km' }),
    ).toBeOnTheScreen();
  });
});

describe('helpers', () => {
  it('computes initials', () => {
    expect(initials('josué de andrade')).toBe('JA');
    expect(initials('Caio')).toBe('C');
    expect(initials('  ')).toBe('?');
  });

  it('has an icon registered for every catalog category', () => {
    const missing = ALL_CATEGORIES.filter((c) => !isIconName(c.icon)).map((c) => c.icon);
    expect(missing).toEqual([]);
  });
});
