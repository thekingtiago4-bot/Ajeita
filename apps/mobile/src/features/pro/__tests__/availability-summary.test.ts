import { summarizeAvailability } from '../availabilitySummary';

describe('summarizeAvailability', () => {
  it('groups consecutive weekdays with the same hours', () => {
    const week = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 480, endMinute: 1080 }));
    expect(summarizeAvailability([...week, { weekday: 6, startMinute: 480, endMinute: 720 }])).toBe(
      'Seg–Sex 08:00–18:00 · Sáb 08:00–12:00',
    );
  });
  it('handles split shifts and empty schedules', () => {
    expect(summarizeAvailability([])).toBe('Nenhum horário definido');
    expect(
      summarizeAvailability([
        { weekday: 2, startMinute: 480, endMinute: 720 },
        { weekday: 2, startMinute: 780, endMinute: 1080 },
      ]),
    ).toBe('Ter 08:00–12:00, 13:00–18:00');
  });
});
